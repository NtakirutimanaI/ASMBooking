// Users: one page with Passengers, Drivers and Admins tabs, as in the mobile app.
import React from "react";
import { useSearchParams } from "react-router-dom";
import Passengers from "./Passengers";
import Drivers from "./Drivers";

const TABS = [["passenger", "Passengers"], ["drivers", "Drivers"], ["admin", "Admins"]];

export default function Users() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get("tab")) ? params.get("tab") : "passenger";
  return (
    <div className="space-y-3">
      <div className="flex w-fit gap-1 rounded bg-white p-1 shadow-sm" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setParams(k === "passenger" ? {} : { tab: k })}
            className={`rounded px-4 py-1.5 text-sm ${tab === k ? "bg-[#00566C] font-bold text-white" : "text-[#00566C] hover:bg-[#E0F0F4]"}`}>{label}</button>
        ))}
      </div>
      {tab === "drivers" ? <Drivers /> : <Passengers key={tab} role={tab} />}
    </div>
  );
}
