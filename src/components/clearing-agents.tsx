"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Phone, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/primitives";
import { PhoneInput, phoneValue } from "@/components/forms";
import { api } from "@/lib/client/api";
import { clearingAgentSchema, MAX_CLEARING_AGENTS } from "@/modules/identity/schemas";

export interface AgentRow {
  id?: string;
  name: string | null;
  phone: string;
}

/** Name + phone row with an Add button. Validates with the same schema as the server. */
function AddAgent({ onAdd, busy, defaultDial }: { onAdd: (a: { name?: string; phone: string }) => Promise<boolean> | boolean; busy?: boolean; defaultDial: string }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState({ dial: defaultDial, local: "" });
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2 rounded-lg border border-dashed border-navy-200 p-3">
      <div className="grid gap-2 sm:grid-cols-[1fr_1.4fr]">
        <Input placeholder="Agent name (optional)" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label="Clearing agent name" data-testid="agent-name" />
        <PhoneInput value={phone} onChange={setPhone} />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button
        type="button"
        variant="outline"
        size="md"
        loading={busy}
        disabled={!phone.local.trim()}
        data-testid="add-agent"
        onClick={async () => {
          const r = clearingAgentSchema.safeParse({ name, phone: phoneValue(phone) });
          if (!r.success) return setError(r.error.issues[0]?.message ?? "Check the number");
          setError(null);
          if (await onAdd({ name: r.data.name, phone: r.data.phone })) {
            setName("");
            setPhone({ dial: phone.dial, local: "" });
          }
        }}
      >
        <Plus /> Add clearing agent
      </Button>
    </div>
  );
}

function AgentList({ agents, onRemove, removing }: { agents: AgentRow[]; onRemove: (i: number) => void; removing?: string | null }) {
  if (agents.length === 0) return null;
  return (
    <ul className="space-y-2" data-testid="agent-list">
      {agents.map((a, i) => (
        <li key={a.id ?? a.phone} className="flex items-center justify-between gap-2 rounded-lg bg-navy-50/60 px-3 py-2 text-sm">
          <span className="min-w-0">
            <span className="block font-semibold">{a.name || "Clearing agent"}</span>
            <span className="flex items-center gap-1 text-slate-600">
              <Phone className="size-3.5" /> {a.phone}
            </span>
          </span>
          <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${a.name ?? a.phone}`} loading={!!a.id && removing === a.id} onClick={() => onRemove(i)}>
            <Trash2 className="text-red-600" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

/** Sign-up: collect clearing agents locally; they are sent with the registration. */
export function ClearingAgentsInput({ value, onChange, defaultDial }: { value: AgentRow[]; onChange: (v: AgentRow[]) => void; defaultDial: string }) {
  return (
    <div className="space-y-2">
      <AgentList agents={value} onRemove={(i) => onChange(value.filter((_, j) => j !== i))} />
      {value.length < MAX_CLEARING_AGENTS && (
        <AddAgent
          defaultDial={defaultDial}
          onAdd={(a) => {
            if (value.some((x) => x.phone === a.phone)) return false;
            onChange([...value, { name: a.name ?? null, phone: a.phone }]);
            return true;
          }}
        />
      )}
    </div>
  );
}

/** Profile: add / remove clearing agents on the server. */
export function ClearingAgentsManager({ agents, defaultDial }: { agents: AgentRow[]; defaultDial: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3" data-testid="clearing-agents">
      {agents.length === 0 && <p className="text-sm text-slate-500">No clearing agents yet. Drivers on your trips see these numbers for customs paperwork.</p>}
      <AgentList
        agents={agents}
        removing={removing}
        onRemove={async (i) => {
          const a = agents[i];
          if (!a.id) return;
          setRemoving(a.id);
          setError(null);
          try {
            await api(`/api/agency/clearing-agents/${a.id}`, { method: "DELETE", success: "Clearing agent removed" });
            router.refresh();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setRemoving(null);
          }
        }}
      />
      {agents.length < MAX_CLEARING_AGENTS && (
        <AddAgent
          defaultDial={defaultDial}
          busy={busy}
          onAdd={async (a) => {
            setBusy(true);
            setError(null);
            try {
              await api("/api/agency/clearing-agents", { json: a, success: "Clearing agent added" });
              router.refresh();
              return true;
            } catch (e) {
              setError((e as Error).message);
              return false;
            } finally {
              setBusy(false);
            }
          }}
        />
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

/** Read-only list with call links (driver's trip screen). */
export function ClearingAgentContacts({ agents }: { agents: AgentRow[] }) {
  if (agents.length === 0) return null;
  return (
    <ul className="space-y-2" data-testid="agent-contacts">
      {agents.map((a) => (
        <li key={a.id ?? a.phone}>
          <a href={`tel:${a.phone}`} className="flex min-h-12 items-center justify-between gap-2 rounded-lg border border-navy-100 px-3 py-2 text-sm hover:bg-navy-50">
            <span>
              <span className="block font-semibold">{a.name || "Clearing agent"}</span>
              <span className="text-slate-600">{a.phone}</span>
            </span>
            <Phone className="size-5 text-brand-600" />
          </a>
        </li>
      ))}
    </ul>
  );
}
