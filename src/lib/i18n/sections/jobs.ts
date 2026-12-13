type JobsStrings = {
  title: string;
  description: string;
  // CV quick-links
  cvCzech: string;
  cvEnglish: string;
  // Header / refresh
  lastChecked: string;
  never: string;
  checking: string;
  refreshOk: string;
  refreshErr: string;
  refreshRateLimited: string;
  sourceErrors: string;
  // Data sources
  sourcesTitle: string;
  sourcesDescription: string;
  sourcesShow: string;
  sourcesHide: string;
  sourceKindJson: string;
  sourceKindHtml: string;
  sourceKindRss: string;
  sourceFound: (n: number) => string;
  sourceRemoved: (n: number) => string;
  sourceComplete: string;
  sourceCompleteHint: string;
  sourcePartial: string;
  sourcePartialHint: string;
  sourceNoRun: string;
  sourceOpen: string;
  // Filters
  searchPlaceholder: string;
  roleAll: string;
  roleFrontend: string;
  roleFullstack: string;
  roleSoftware: string;
  sourceAll: string;
  shortlistedOnly: string;
  // Sort + fit filters
  sortLabel: string;
  sortBestFit: string;
  sortLowestFit: string;
  sortNewest: string;
  sortRemote: string;
  sortLocation: string;
  priorityOnly: string;
  strongFitOnly: string;
  // Fit score + skills
  fitSuffix: string;
  fitUnknown: string;
  fitUnknownHint: string;
  fitHint: (matched: number, missing: number) => string;
  fitYouHave: string;
  fitGaps: string;
  // Listing cards
  appliedBadge: string;
  savedBadge: string;
  savePosition: string;
  positionSaved: string;
  importing: string;
  saveDraft: string;
  openOriginal: string;
  shortlist: string;
  unshortlist: string;
  deleteListing: string;
  deleteSelected: (count: number) => string;
  deleteListingsTitle: string;
  deleteListingsDescription: (count: number) => string;
  selectedListings: (count: number) => string;
  listingDeleted: string;
  noListingsYet: string;
  noListingsDescription: string;
  noMatches: string;
  noMatchesDescription: string;
  listingsShown: string;
  tableActions: string;
  // Apply dialog / application form
  applyTitle: string;
  position: string;
  company: string;
  link: string;
  coverLetter: string;
  coverLetterPlaceholder: string;
  loadTemplate: string;
  builtinTemplatesGroup: string;
  savedTemplatesGroup: string;
  overwriteLetterConfirm: string;
  saveAsTemplate: string;
  notes: string;
  notesPlaceholder: string;
  saving: string;
  signInFirst: string;
  couldNotSave: string;
  couldNotDelete: string;
  cancel: string;
  save: string;
  // Applied view
  statusLabel: string;
  history: string;
  deleteApplication: string;
  deleteApplicationConfirm: string;
  applicationDeleted: string;
  eventApplied: string;
  eventStatus: string;
  eventNote: string;
  // Application contact
  contactLabel: string;
  contactName: string;
  contactEmail: string;
  contactMigrationPending: string;
  contactSaveFailed: string;
  // Templates manager
  placeholdersHint: string;
  templateSaved: string;
  nameRequired: string;
  bodyRequired: string;
  checkOffers: string;
};

export const jobs: { en: JobsStrings; cs: JobsStrings } = {
  en: {
    title: "Career",
    description:
      "Frontend, fullstack and AI integration roles in Prague and remote from Czechia. Prepare and track each application.",
    cvCzech: "Open Czech CV",
    cvEnglish: "Open English CV",
    lastChecked: "Last checked",
    never: "never",
    checking: "Checking…",
    refreshOk: "Job boards checked.",
    refreshErr: "Could not check the job boards. Please try again.",
    refreshRateLimited: "Too many refreshes — try again in a few minutes.",
    sourceErrors: "Some boards failed on the last check",
    sourcesTitle: "Where these offers come from",
    sourcesDescription:
      "Job boards and direct employer feeds. Availability is checked each time you check for new offers; uncertain results stay hidden.",
    sourcesShow: "Show sources",
    sourcesHide: "Hide sources",
    sourceKindJson: "JSON API",
    sourceKindHtml: "HTML",
    sourceKindRss: "RSS",
    sourceFound: (n: number) => `${n} found`,
    sourceRemoved: (n: number) => `${n} removed`,
    sourceComplete: "Full board",
    sourceCompleteHint:
      "One request returns the whole board, so an offer missing from the response is removed straight away.",
    sourcePartial: "Partial",
    sourcePartialHint:
      "This board is read page by page, so a missing offer is checked over HTTP first and removed only once its page is gone.",
    sourceNoRun: "Not checked yet",
    sourceOpen: "Open board",
    searchPlaceholder: "Search title, company, location…",
    roleAll: "All roles",
    roleFrontend: "Frontend",
    roleFullstack: "Fullstack",
    roleSoftware: "Software",
    sourceAll: "All sources",
    shortlistedOnly: "Shortlisted",
    sortLabel: "Sort",
    sortBestFit: "Best fit",
    sortLowestFit: "Lowest fit",
    sortNewest: "Newest",
    sortRemote: "Remote first",
    sortLocation: "Location A–Z",
    priorityOnly: "FE + FS",
    strongFitOnly: "Strong fit",
    fitSuffix: "stack overlap",
    fitUnknown: "No tech listed",
    fitUnknownHint:
      "This posting names no recognizable technology, so it can't be scored.",
    fitHint: (matched, missing) =>
      `You match ${matched} skill${matched === 1 ? "" : "s"}${
        missing > 0 ? `, ${missing} gap${missing === 1 ? "" : "s"}` : ""
      } for this role.`,
    fitYouHave: "You have",
    fitGaps: "Gaps",
    appliedBadge: "Applied",
    savedBadge: "Saved",
    savePosition: "Save position",
    positionSaved: "Position saved.",
    importing: "Reading page…",
    saveDraft: "Save draft",
    openOriginal: "Open the original posting",
    shortlist: "Shortlist",
    unshortlist: "Remove from shortlist",
    deleteListing: "Delete permanently",
    deleteSelected: (count) => `Delete ${count}`,
    deleteListingsTitle: "Delete selected positions?",
    deleteListingsDescription: (count) =>
      `${count} selected position${count === 1 ? "" : "s"} will be permanently removed from your feed and will not return after another check.`,
    selectedListings: (count) => `${count} selected`,
    listingDeleted: "Selected positions were deleted.",
    noListingsYet: "No open positions yet",
    noListingsDescription:
      "Use “Check now” to refresh selected boards. Career does not run background checks.",
    noMatches: "Nothing matches",
    noMatchesDescription: "Try different filters or clear the search.",
    listingsShown: "positions",
    tableActions: "Actions",
    applyTitle: "Prepare this application",
    position: "Position",
    company: "Company",
    link: "Link",
    coverLetter: "Cover letter",
    coverLetterPlaceholder:
      "Write your cover letter here, or load one of your templates…",
    loadTemplate: "Load template",
    builtinTemplatesGroup: "Starter templates",
    savedTemplatesGroup: "Your templates",
    overwriteLetterConfirm:
      "Replace the current cover letter with the template?",
    saveAsTemplate: "Save letter / template",
    notes: "Notes",
    notesPlaceholder: "Contact person, salary discussed, next steps…",
    saving: "Saving…",
    signInFirst: "Sign in first.",
    couldNotSave: "Could not save. Please try again.",
    couldNotDelete: "Could not delete. Please try again.",
    cancel: "Cancel",
    save: "Save",
    statusLabel: "Status",
    history: "History",
    deleteApplication: "Delete application",
    deleteApplicationConfirm:
      "Delete this application and its history? This cannot be undone.",
    applicationDeleted: "Application deleted.",
    eventApplied: "Applied",
    eventStatus: "Status →",
    eventNote: "Note",
    contactLabel: "Contact at the company",
    contactName: "Contact name",
    contactEmail: "Contact email",
    contactMigrationPending:
      "Contact fields appear once supabase/migrations/20260916141348_job_application_contacts.sql has been applied.",
    contactSaveFailed: "The stage and notes were saved; the contact could not be.",
    placeholdersHint:
      "Placeholders {{position}}, {{company}}, {{source}} and {{date}} are filled in when the template is loaded.",
    templateSaved: "Template saved.",
    nameRequired: "Name is required.",
    bodyRequired: "Template text is required.",
    checkOffers: "Check for new offers",
  },
  cs: {
    title: "Kariéra",
    description:
      "Frontend, fullstack a AI integrace v Praze a na dálku z Česka. Připravte a sledujte každou přihlášku.",
    cvCzech: "Otevřít české CV",
    cvEnglish: "Otevřít anglické CV",
    lastChecked: "Naposledy zkontrolováno",
    never: "nikdy",
    checking: "Kontroluji…",
    refreshOk: "Pracovní portály zkontrolovány.",
    refreshErr: "Portály se nepodařilo zkontrolovat. Zkuste to znovu.",
    refreshRateLimited: "Příliš mnoho kontrol — zkuste to za pár minut.",
    sourceErrors: "Některé portály při poslední kontrole selhaly",
    sourcesTitle: "Odkud nabídky pocházejí",
    sourcesDescription:
      "Pracovní portály a přímé zdroje zaměstnavatelů. Dostupnost se ověřuje při každé kontrole nových nabídek; nejisté výsledky zůstávají skryté.",
    sourcesShow: "Zobrazit zdroje",
    sourcesHide: "Skrýt zdroje",
    sourceKindJson: "JSON API",
    sourceKindHtml: "HTML",
    sourceKindRss: "RSS",
    sourceFound: (n: number) => `nalezeno ${n}`,
    sourceRemoved: (n: number) => `odebráno ${n}`,
    sourceComplete: "Celý portál",
    sourceCompleteHint:
      "Jeden dotaz vrátí celý portál, takže nabídka chybějící v odpovědi se odebere okamžitě.",
    sourcePartial: "Částečný",
    sourcePartialHint:
      "Tento portál se čte po stránkách, takže se chybějící nabídka nejdřív ověří přes HTTP a odebere se až ve chvíli, kdy její stránka zmizí.",
    sourceNoRun: "Zatím nezkontrolováno",
    sourceOpen: "Otevřít portál",
    searchPlaceholder: "Hledat pozici, firmu, lokalitu…",
    roleAll: "Všechny role",
    roleFrontend: "Frontend",
    roleFullstack: "Fullstack",
    roleSoftware: "Software",
    sourceAll: "Všechny zdroje",
    shortlistedOnly: "Oblíbené",
    sortLabel: "Řadit",
    sortBestFit: "Nejlepší shoda",
    sortLowestFit: "Nejnižší shoda",
    sortNewest: "Nejnovější",
    sortRemote: "Nejdříve remote",
    sortLocation: "Lokalita A–Z",
    priorityOnly: "FE + FS",
    strongFitOnly: "Silná shoda",
    fitSuffix: "shoda",
    fitUnknown: "Bez technologií",
    fitUnknownHint:
      "Inzerát neuvádí žádnou rozpoznatelnou technologii, nelze ho ohodnotit.",
    fitHint: (matched, missing) =>
      `Shoda: ${matched} ${csSkills(matched)}${
        missing > 0 ? `, ${missing} ${csGaps(missing)}` : ""
      }.`,
    fitYouHave: "Umíš",
    fitGaps: "Chybí",
    appliedBadge: "Přihlášeno",
    savedBadge: "Uloženo",
    savePosition: "Uložit pozici",
    positionSaved: "Pozice byla uložena.",
    importing: "Načítám stránku…",
    saveDraft: "Uložit koncept",
    openOriginal: "Otevřít původní inzerát",
    shortlist: "Přidat do oblíbených",
    unshortlist: "Odebrat z oblíbených",
    deleteListing: "Nenávratně smazat",
    deleteSelected: (count) => `Smazat (${count})`,
    deleteListingsTitle: "Smazat vybrané pozice?",
    deleteListingsDescription: (count) =>
      `${count} vybraných pozic bude trvale odebráno z tvého přehledu a nevrátí se ani po další kontrole.`,
    selectedListings: (count) => `Vybráno: ${count}`,
    listingDeleted: "Vybrané pozice byly smazány.",
    noListingsYet: "Zatím žádné otevřené pozice",
    noListingsDescription:
      "Vybrané portály načtete tlačítkem „Zkontrolovat teď“. Kariéra nespouští kontroly na pozadí.",
    noMatches: "Nic neodpovídá",
    noMatchesDescription: "Zkuste jiné filtry nebo smažte hledání.",
    listingsShown: "pozic",
    tableActions: "Akce",
    applyTitle: "Připravit žádost",
    position: "Pozice",
    company: "Firma",
    link: "Odkaz",
    coverLetter: "Motivační dopis",
    coverLetterPlaceholder:
      "Napište motivační dopis, nebo načtěte některou ze šablon…",
    loadTemplate: "Načíst šablonu",
    builtinTemplatesGroup: "Výchozí šablony",
    savedTemplatesGroup: "Vaše šablony",
    overwriteLetterConfirm: "Nahradit aktuální motivační dopis šablonou?",
    saveAsTemplate: "Uložit dopis / šablonu",
    notes: "Poznámky",
    notesPlaceholder: "Kontaktní osoba, mzda, další kroky…",
    saving: "Ukládání…",
    signInFirst: "Nejprve se přihlaste.",
    couldNotSave: "Nepodařilo se uložit. Zkuste to znovu.",
    couldNotDelete: "Nepodařilo se smazat. Zkuste to znovu.",
    cancel: "Zrušit",
    save: "Uložit",
    statusLabel: "Stav",
    history: "Historie",
    deleteApplication: "Smazat přihlášku",
    deleteApplicationConfirm:
      "Smazat tuto přihlášku včetně historie? Akci nelze vrátit zpět.",
    applicationDeleted: "Přihláška smazána.",
    eventApplied: "Přihlášeno",
    eventStatus: "Stav →",
    eventNote: "Poznámka",
    contactLabel: "Kontakt ve firmě",
    contactName: "Jméno kontaktu",
    contactEmail: "E-mail kontaktu",
    contactMigrationPending:
      "Pole kontaktu se objeví, až bude nasazena migrace supabase/migrations/20260916141348_job_application_contacts.sql.",
    contactSaveFailed: "Fáze a poznámky se uložily, kontakt se uložit nepodařilo.",
    placeholdersHint:
      "Zástupné symboly {{position}}, {{company}}, {{source}} a {{date}} se doplní při načtení šablony.",
    templateSaved: "Šablona uložena.",
    nameRequired: "Název je povinný.",
    bodyRequired: "Text šablony je povinný.",
    checkOffers: "Zkontrolovat nové nabídky",
  },
};

// Czech plural for "dovednost" (skill): 1 → singular, 2–4 → few, 0/5+ → many.
function csSkills(n: number): string {
  if (n === 1) return "dovednost";
  if (n >= 2 && n <= 4) return "dovednosti";
  return "dovedností";
}

// Czech plural for "mezera" (gap): 1 → singular, 2–4 → few, 0/5+ → many.
function csGaps(n: number): string {
  if (n === 1) return "mezera";
  if (n >= 2 && n <= 4) return "mezery";
  return "mezer";
}
