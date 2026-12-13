"use client";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, ExternalLink, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirmation } from "@/components/ui/confirmation-dialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SimpleSelect } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { useDict, useLang } from "@/lib/i18n";
import { devJobs } from "@/lib/i18n/sections/dev-jobs";
import { formatOfferDate, pragueToday } from "@/lib/jobs/offers";
import { isGoogleLetterUrl, progressEventLabel } from "@/lib/jobs/pipeline";
import { fetchJobApplicationEventsFor } from "@/lib/queries/fetchers";
import { createClient } from "@/lib/supabase/client";
import { qk } from "@/lib/queries/keys";
import type { JobApplication, JobApplicationEvent, JobApplicationStatus, Updater } from "@/lib/types";

export function CareerProgressDialog({ app, onClose, setApplications, previewEvents, onRowGone }: {
  app: JobApplication; onClose: () => void; setApplications: Updater<JobApplication[]>;
  /** /dev-preview only: the fixture history, so the preview reads no network. */
  previewEvents?: JobApplicationEvent[];
  /**
   * Called when the dialog closes and the row's Update button is gone: after a delete, or after a save that moved
   * the row out of the stage filter. The list places focus instead.
   */
  onRowGone?: () => void;
}) {
  const t = useDict();
  const { lang } = useLang();
  const cs = lang === "cs";
  const d = devJobs[lang];
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirmation();
  const [status, setStatus] = useState(app.status);
  const [response, setResponse] = useState(app.response_kind ?? "none");
  const [date, setDate] = useState(app.responded_on ?? "");
  const [followUp, setFollowUp] = useState(app.next_follow_up_at?.slice(0,10) ?? "");
  const [notes, setNotes] = useState(app.notes ?? "");
  // PostgREST omits a column that does not exist, so the presence of the key is
  // the honest test for whether the contact migration has been applied.
  const contactsAvailable = "contact_name" in app || "contact_email" in app;
  const [contactName, setContactName] = useState(app.contact_name ?? "");
  const [contactEmail, setContactEmail] = useState(app.contact_email ?? "");
  const [contactFailed, setContactFailed] = useState(false);
  const deleted = useRef(false);
  // The dialog has no Radix trigger to return focus to, so it remembers the button that opened it.
  const [opener] = useState(() => (typeof document !== "undefined" && document.activeElement instanceof HTMLElement ? document.activeElement : null));
  // The Prague day, the one update_job_application_progress checks a first answer against.
  const [today] = useState(() => pragueToday());
  // One application's history, read when the dialog opens: newest first, at most 100 events.
  const history = useQuery({
    queryKey: [...qk.jobApplicationEventsFor, app.id],
    queryFn: () => previewEvents
      ? previewEvents.filter(event => event.application_id === app.id).toSorted((a, b) => b.created_at.localeCompare(a.created_at))
      : fetchJobApplicationEventsFor(app.id),
    retry: false,
  });
  const save = useMutation({
    mutationFn: async () => {
      if (response !== "none" && (!date || date < app.applied_on || date > today)) throw new Error("date");
      const supabase = createClient();
      const { data, error } = await supabase.rpc("update_job_application_progress", {
        p_id: app.id, p_status: status, p_responded_on: response === "none" ? null : date,
        p_response_kind: response === "none" ? null : response,
        p_follow_up_at: followUp ? `${followUp}T09:00:00Z` : null, p_notes: notes,
      });
      if (error || !data) throw error ?? new Error("no-data");
      const row = data as JobApplication;
      // The progress RPC is a whole-row update of the stage/response columns and
      // knows nothing about contacts, so the contact pair is a second, own-only
      // write guarded by the same RLS policies. It runs only when it changed.
      const changed = contactName.trim() !== (app.contact_name ?? "") || contactEmail.trim() !== (app.contact_email ?? "");
      if (!contactsAvailable || !changed) return { row, contactFailed: false };
      const { data: withContact, error: contactError } = await supabase.from("job_applications")
        .update({ contact_name: contactName.trim() || null, contact_email: contactEmail.trim() || null, updated_at: new Date().toISOString() })
        .eq("id", app.id).select().single();
      if (contactError || !withContact) return { row, contactFailed: true };
      return { row: withContact as JobApplication, contactFailed: false };
    },
    onSuccess: ({ row, contactFailed: failed }) => {
      setApplications(old => old.map(item => item.id === row.id ? row : item));
      void qc.invalidateQueries({queryKey:qk.jobApplications});
      // Also covers this application's history key.
      void qc.invalidateQueries({queryKey:qk.jobApplicationEvents});
      setContactFailed(failed);
      if (!failed) onClose();
    },
  });
  const remove = useMutation({
    mutationFn: async () => {
      const { error } = await createClient().from("job_applications").delete().eq("id", app.id);
      if (error) throw error;
    },
    onSuccess: () => {
      deleted.current = true;
      setApplications(old => old.filter(item => item.id !== app.id));
      void qc.invalidateQueries({queryKey:qk.jobApplications});
      void qc.invalidateQueries({queryKey:qk.jobApplicationEvents});
      toast.ok(t.jobs.applicationDeleted);
      onClose();
    },
    onError: () => toast.err(t.jobs.couldNotDelete),
  });
  async function deleteApplication() {
    const ok = await confirm({
      title: t.jobs.deleteApplication,
      description: t.jobs.deleteApplicationConfirm,
      confirmLabel: t.common.delete,
      cancelLabel: t.common.cancel,
      destructive: true,
    });
    if (ok) remove.mutate();
  }
  const busy = save.isPending || remove.isPending;
  const driveLetter = app.cover_letter_url && isGoogleLetterUrl(app.cover_letter_url) ? app.cover_letter_url : null;
  const letterText = app.cover_letter?.trim() ? app.cover_letter : "";
  const statuses = d.statuses as Record<JobApplicationStatus, string>;
  function eventText(event: JobApplicationEvent): string {
    if (event.kind === "applied") {
      // The send date only when it differs from the day the event was recorded, which the row already shows.
      const sent = formatOfferDate(event.detail?.slice(0, 10) || event.created_at, lang);
      return sent === formatOfferDate(event.created_at, lang) ? d.eventSent : d.eventApplied(sent);
    }
    if (event.kind === "status") return d.eventStatus(statuses[event.detail as JobApplicationStatus] ?? event.detail ?? "");
    return progressEventLabel(event.detail, cs) || d.eventNote;
  }
  return <Dialog open onOpenChange={open => !open && !busy && onClose()}><DialogContent className="max-w-xl"
    onCloseAutoFocus={event => {
      event.preventDefault();
      if (!deleted.current && opener?.isConnected) opener.focus();
      else onRowGone?.();
    }}>
    <DialogTitle>{d.progressTitle}</DialogTitle>
    <DialogDescription className="text-sm break-words">{[app.company, app.title].filter(Boolean).join(" · ")}</DialogDescription>
    <form className="mt-3 space-y-4" onSubmit={event => {event.preventDefault();save.mutate();}}>
      <div className="space-y-1.5"><Label>{d.stage}</Label><SimpleSelect value={status} onValueChange={value=>setStatus(value as JobApplication["status"])} aria-label={d.stage} className="text-base md:text-[13px]" options={[
        {value:"applied",label:cs?"Odesláno":"Applied"},{value:"interviewing",label:cs?"Pohovory":"Interviewing"},
        {value:"offer",label:cs?"Nabídka":"Offer"},{value:"rejected",label:cs?"Zamítnuto":"Rejected"},{value:"withdrawn",label:cs?"Staženo":"Withdrawn"},
      ]}/></div>
      <div className="space-y-1.5"><Label>{cs ? "První skutečná odpověď" : "First substantive response"}</Label><SimpleSelect value={response} onValueChange={setResponse} aria-label={cs ? "První skutečná odpověď" : "First substantive response"} className="text-base md:text-[13px]" options={[
        {value:"none",label:cs?"Bez odpovědi":"No response"},{value:"positive",label:cs?"Zájem / pozvání":"Interest / invitation"},
        {value:"negative",label:cs?"Zamítnutí":"Rejection"},{value:"neutral",label:cs?"Dotaz / jiná odpověď":"Question / other response"},
      ]}/><p className="text-sm text-foreground-muted">{cs?"Automatické potvrzení přijetí CV sem nepočítej.":"Do not count an automated acknowledgement of your CV."}</p></div>
      {response !== "none" && <div className="space-y-1.5"><Label htmlFor="response-date">{cs?"Datum první odpovědi":"First response date"}</Label><Input id="response-date" type="date" min={app.applied_on} max={today} required value={date} onChange={event=>setDate(event.target.value)} className="text-base md:text-[13px]"/></div>}
      <div className="space-y-1.5"><Label htmlFor="follow-up-date">{cs?"Kdy se připomenout":"Follow-up date"}</Label><Input id="follow-up-date" type="date" value={followUp} onChange={event=>setFollowUp(event.target.value)} className="text-base md:text-[13px]"/></div>
      <fieldset className="space-y-1.5"><legend className="text-sm font-medium">{t.jobs.contactLabel}</legend>
        {contactsAvailable ? <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="contact-name">{t.jobs.contactName}</Label><Input id="contact-name" maxLength={200} value={contactName} onChange={event=>setContactName(event.target.value)} className="text-base md:text-[13px]"/></div>
          <div className="space-y-1.5"><Label htmlFor="contact-email">{t.jobs.contactEmail}</Label><Input id="contact-email" type="email" maxLength={200} value={contactEmail} onChange={event=>setContactEmail(event.target.value)} className="text-base md:text-[13px]"/></div>
        </div> : <p className="text-sm text-foreground-muted">{t.jobs.contactMigrationPending}</p>}
      </fieldset>
      <div className="space-y-1.5"><Label htmlFor="progress-notes">{cs?"Poznámky a další krok":"Notes and next step"}</Label><Textarea id="progress-notes" value={notes} onChange={event=>setNotes(event.target.value)} rows={4} className="text-base md:text-sm"/></div>
      {contactFailed && <p role="alert" className="text-sm text-destructive">{t.jobs.contactSaveFailed}</p>}
      {save.isError && <p role="alert" className="text-sm text-destructive">{cs?"Změny se nepodařilo uložit. Zkontroluj data a zkus to znovu.":"Could not save changes. Check the dates and try again."}</p>}
      <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{cs?"Zrušit":"Cancel"}</Button><Button disabled={busy}>{save.isPending?(cs?"Ukládám…":"Saving…"):(cs?"Uložit":"Save")}</Button></div>
    </form>
    <section aria-labelledby="progress-history" className="mt-5 border-t border-border pt-4">
      <h3 id="progress-history" className="text-sm font-semibold">{d.history}</h3>
      {history.isPending ? <p role="status" className="mt-2 text-sm text-foreground-muted">{d.historyLoading}</p>
        : history.isError ? <p role="alert" className="mt-2 text-sm">{d.historyFailed}</p>
        : history.data.length === 0 ? <p className="mt-2 text-sm text-foreground-muted">{d.historyEmpty}</p>
        : <ol className="mt-2 space-y-1.5 text-sm">{history.data.map(event => <li key={event.id} className="flex flex-wrap gap-x-2">
            <span className="tabular-nums text-foreground-muted">{formatOfferDate(event.created_at, lang)}</span>
            <span className="min-w-0 break-words">{eventText(event)}</span>
          </li>)}</ol>}
    </section>
    <section aria-labelledby="progress-letter" className="mt-5 border-t border-border pt-4">
      <h3 id="progress-letter" className="text-sm font-semibold">{d.sentLetter}</h3>
      {driveLetter ? <Button asChild variant="outline" size="sm" className="mt-2"><a href={driveLetter} target="_blank" rel="noreferrer">{d.sentLetterDrive}<ExternalLink aria-hidden /></a></Button> : null}
      {letterText ? <div className="mt-2 space-y-2">
          <p className="max-h-48 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-border bg-surface-inset p-3 text-sm leading-relaxed">{letterText}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(letterText).then(() => toast.ok(d.copied), () => toast.err(d.copyFailed))}><Copy aria-hidden />{d.copyLetter}</Button>
        </div>
        : !driveLetter && <p className="mt-2 text-sm text-foreground-muted">{d.letterNone}</p>}
    </section>
    <div className="mt-5 border-t border-border pt-4">
      <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => void deleteApplication()} disabled={busy}><Trash2 aria-hidden />{t.jobs.deleteApplication}</Button>
    </div>
  </DialogContent></Dialog>;
}
