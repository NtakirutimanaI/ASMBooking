// Opening a page: the page you are on stays on screen with the DIRECT RIDE loader over it, and
// the new page appears only once its first content is loaded (instead of a page-wide loading
// screen). Used as the root stack's screenLayout (navigation/RootNavigator.js), with transparent
// cards and the previous page kept attached.
//
// How it knows: every <BrandLoader> inside the new page registers itself here. While the page's
// first loaders are on screen, the page is kept invisible and the loader shows over the page
// below; when none are left (or after 10 s at most) the page fades in. Loaders shown later
// (pull to refresh, a list reloading) appear inside the page as usual.
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "@react-navigation/native";
import { View, Animated, StyleSheet } from "../ui/native";
import { BrandLoader } from "./BrandLoader";

import { PageLoadContext } from "./pageLoadContext";
export { PageLoadContext };

const SETTLE_MS = 80; // a page with no loader shows after this
const MAX_WAIT_MS = 10000;

export function PageShell({ children }) {
  const theme = useTheme();
  const [ready, setReady] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;
  const state = useRef({ count: 0, ready: false, timer: null }).current;

  const ctx = useMemo(() => {
    const finish = () => {
      if (state.ready) return;
      state.ready = true;
      setReady(true);
    };
    const check = () => {
      clearTimeout(state.timer);
      state.timer = setTimeout(() => { if (state.count === 0) finish(); }, SETTLE_MS);
    };
    return {
      finish, check,
      register() {
        if (state.ready) return () => {};
        state.count += 1;
        clearTimeout(state.timer);
        let done = false;
        return () => { if (done) return; done = true; state.count -= 1; check(); };
      },
    };
  }, [state]);

  // Children's effects (their loaders registering) run before this one.
  useEffect(() => {
    ctx.check();
    const cap = setTimeout(ctx.finish, MAX_WAIT_MS);
    return () => { clearTimeout(cap); clearTimeout(state.timer); };
  }, [ctx, state]);

  useEffect(() => {
    if (ready) Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: true }).start();
  }, [ready, fade]);

  return (
    <View style={[styles.fill, ready && { backgroundColor: theme.colors.background }]} keepColor>
      <PageLoadContext.Provider value={ctx}>
        <Animated.View style={[styles.fill, { opacity: fade }]} pointerEvents={ready ? "auto" : "none"}>
          {children}
        </Animated.View>
      </PageLoadContext.Provider>
      {!ready ? (
        <View style={[StyleSheet.absoluteFill, styles.center]} pointerEvents="none">
          <BrandLoader overlay />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: "transparent" },
  center: { alignItems: "center", justifyContent: "center" },
});
