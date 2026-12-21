// Opening, saving and sharing generated bills and reports.
// Phones: the file is downloaded into the app's private cache with the user's sign-in, then the
// system share sheet opens (WhatsApp, Instagram, email, Save to Files, Drive, print...).
// Web build: the file is downloaded by the browser.
import { Platform, Share } from "../ui/native";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { API_BASE } from "../services/api";
import { getToken } from "../services/storage";

const MIME = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
const UTI = { pdf: "com.adobe.pdf", xlsx: "org.openxmlformats.spreadsheetml.sheet" };
const safeName = (s) => String(s || "document").replace(/[^\w.-]+/g, "_").slice(0, 80);

// path: "/documents/<id>/file" (admins) or "/documents/mine/<id>/file" (own bills)
export async function shareDocumentFile({ path, number, format = "pdf", title }) {
  const token = await getToken();
  const url = `${API_BASE}${path}?download=1`;
  const fileName = `${safeName(number)}.${format}`;
  const headers = token ? { Authorization: `Bearer ${token}` } : {};

  if (Platform.OS === "web") {
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`Could not download the document (${res.status})`);
    const blob = await res.blob();
    const href = URL.createObjectURL(blob);
    const a = Object.assign(document.createElement("a"), { href, download: fileName });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 2000);
    return { saved: true };
  }

  const target = `${FileSystem.cacheDirectory}${fileName}`;
  const result = await FileSystem.downloadAsync(url, target, { headers });
  if (result.status !== 200) {
    await FileSystem.deleteAsync(target, { idempotent: true });
    throw new Error(result.status === 404 ? "This document is not available." : `Could not download the document (${result.status})`);
  }
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
  await Sharing.shareAsync(result.uri, { mimeType: MIME[format], UTI: UTI[format], dialogTitle: title || fileName });
  return { shared: true };
}

// Shares an expiring download link as text (any app that accepts text: WhatsApp, SMS, email...).
export async function shareLinkText({ url, title, number, expiresAt }) {
  const until = expiresAt ? new Date(expiresAt).toLocaleString() : "";
  const message = `${title || "Document"} (${number}) from DIRECT RIDE: ${url}${until ? `\nLink valid until ${until}.` : ""}`;
  if (Platform.OS === "web") {
    try { await navigator.clipboard.writeText(message); } catch { /* clipboard blocked */ }
    return { copied: true, message };
  }
  await Share.share({ message, title: title || number });
  return { shared: true, message };
}
