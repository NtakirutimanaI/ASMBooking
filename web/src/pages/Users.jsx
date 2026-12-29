// Users: one page with Passengers, Drivers and Admins tabs, as in the mobile app.
import React from "react";
import { useSearchParams } from "react-router-dom";
import PageWelcome from "../components/PageWelcome";
import Passengers from "./Passengers";
import Drivers from "./Drivers";

const TABS = [["passenger", "Passengers", "user"], ["drivers", "Drivers", "steering"], ["admin", "Admins", "shield"]];

export default function Users() {
  const [params, setParams] = useSearchParams();
  // No tab in the address (opened from the sidebar): none selected, the animated page icon instead.
  const tab = TABS.some(([k]) => k === params.get("tab")) ? params.get("tab") : null;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
      <div className="flex w-fit gap-1 rounded bg-white p-1 shadow-sm" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setParams({ tab: k })}
            className={`rounded px-4 py-1.5 text-sm ${tab === k ? "bg-[#00566C] font-bold text-white" : "text-[#00566C] hover:bg-[#E0F0F4]"}`}>{label}</button>
        ))}
      </div>
      </div>
      {!tab ? <PageWelcome icon="users" title="Users" text="Choose who to see: passengers, drivers or administrators." />
        : tab === "drivers" ? <Drivers /> : <Passengers key={tab} role={tab} />}
    </div>
  );
}
