/**
 * The two 21-day growth plans (owner request, 10 December 2026) as daily tasks: the owner's Threads profile and
 * devShark. The source texts are `docs/lukas-threads-21-day-plan.md` and `docs/devshark-21-day-plan.md`; a change to
 * either belongs here too. The plans are fixed for 11 to 31 December 2026, so they are data in code and only the
 * ticks are stored (`growth_plan_checks`).
 */
export const GROWTH_PLAN_IDS = ["threads", "devshark"] as const;
export type GrowthPlanId = (typeof GROWTH_PLAN_IDS)[number];
export type Lang = "en" | "cs";
type Text = Record<Lang, string>;

export const GROWTH_PLAN_START = "2026-12-11";
export const GROWTH_PLAN_END = "2026-12-31";

export type GrowthTask = {
  /** Stable across deploys: `<plan>:<date>:<key>`. The stored tick refers to it. */
  id: string;
  plan: GrowthPlanId;
  date: string;
  /** Prague time, `HH:mm`. A task without a time is a one-off for that day and sorts first. */
  time: string | null;
  title: Text;
  detail: Text | null;
};

export type GrowthPlan = {
  id: GrowthPlanId;
  name: Text;
  account: string;
  summary: Text;
  questions: Text[];
  targets: { label: Text; value: Text }[];
  decisions: { result: Text; next: Text }[];
  doc: string;
};

const t = (cs: string, en: string): Text => ({ cs, en });

export const GROWTH_PLANS: Record<GrowthPlanId, GrowthPlan> = {
  threads: {
    id: "threads",
    name: t("Threads @lukaskouril93", "Threads @lukaskouril93"),
    account: "@lukaskouril93",
    summary: t(
      "Jeden příspěvek denně při 30 minutách práce. Nic se nepublikuje samo, každý příspěvek i odpověď posíláš ty.",
      "One post a day in 30 minutes of work. Nothing is published automatically; you send every post and reply yourself.",
    ),
    questions: [
      t("Udržíš jeden příspěvek denně při 30 minutách práce?", "Can you keep one post a day in 30 minutes of work?"),
      t("Který ze čtyř pilířů přináší nové sledující?", "Which of the four pillars brings new followers?"),
      t("Vyplatí se pokračovat v lednu a s čím?", "Is it worth continuing in January, and with what?"),
    ],
    targets: [
      { label: t("Příspěvky", "Posts"), value: t("21 z 21 dní", "21 of 21 days") },
      { label: t("Odpovědi u cizích účtů", "Replies on other accounts"), value: t("150", "150") },
      { label: t("Medián zobrazení v týdnu 3", "Median views in week 3"), value: t("dvojnásobek týdne 1", "twice week 1") },
      { label: t("Noví sledující", "New followers"), value: t("zapsat, bez cílového čísla", "record, no target number") },
    ],
    decisions: [
      { result: t("Aspoň 18 příspěvků a medián zobrazení roste", "At least 18 posts and median views grow"), next: t("Pokračovat v lednu, zdvojit nejlepší pilíř, nejslabší škrtnout", "Continue in January, double the best pillar, drop the weakest") },
      { result: t("Aspoň 18 příspěvků, zobrazení stojí", "At least 18 posts, views flat"), next: t("Další 2 týdny zkoušet jen první věty a čas publikace", "Two more weeks testing only first lines and posting time") },
      { result: t("Méně než 18 příspěvků", "Fewer than 18 posts"), next: t("Kadence je moc, přejít na 4 příspěvky týdně", "The cadence is too much; move to 4 posts a week") },
    ],
    doc: "docs/lukas-threads-21-day-plan.md",
  },
  devshark: {
    id: "devshark",
    name: t("devShark @devshark.app", "devShark @devshark.app"),
    account: "@devshark.app",
    summary: t(
      "devShark publikuje sám: karusel v 16:00 na Instagramu a Threads, druhý příspěvek v 19:00 na Threads. Tvoje práce je číst čísla a odpovídat.",
      "devShark publishes on its own: a carousel at 16:00 on Instagram and Threads, a second post at 19:00 on Threads. Your work is reading the numbers and replying.",
    ),
    questions: [
      t("Která témata přinášejí sdílení na Instagramu a odpovědi na Threads?", "Which topics bring shares on Instagram and replies on Threads?"),
      t("Zlepší střídání černého, bílého a zeleného pozadí vzhled profilu a je zelené čitelné?", "Does rotating black, white and green grounds improve the profile, and is green readable?"),
      t("Vedou příspěvky lidi na devshark.app?", "Do the posts bring people to devshark.app?"),
    ],
    targets: [
      { label: t("Publikované příspěvky", "Published posts"), value: t("40 ze 40", "40 of 40") },
      { label: t("Zapsané dny", "Days recorded"), value: t("21 z 21", "21 of 21") },
      { label: t("Komentáře a odpovědi", "Comments and replies"), value: t("všechny do 24 hodin, ve svátky do 27. 12.", "all within 24 hours, by 27 December over the holidays") },
      { label: t("Medián zobrazení v týdnu 3", "Median views in week 3"), value: t("vyšší než v týdnu 1", "higher than week 1") },
    ],
    decisions: [
      { result: t("Zobrazení rostou a jeden pilíř vede aspoň dvojnásobně", "Views grow and one pillar leads at least twofold"), next: t("V lednu dát vítěznému pilíři polovinu míst, nejslabší škrtnout", "Give the winning pillar half the slots in January, drop the weakest") },
      { result: t("Zobrazení stojí, příspěvky vycházejí", "Views flat, posts go out"), next: t("Dva týdny zkoušet jen první snímek a první větu popisku", "Two weeks testing only the first slide and the caption's first line") },
      { result: t("Na Threads v 19:00 skoro žádné odpovědi", "Almost no replies on Threads at 19:00"), next: t("Druhý příspěvek zrušit a nechat jeden denně na obou kanálech", "Drop the second post and keep one a day on both channels") },
      { result: t("Zelené pozadí je špatně čitelné", "The green ground is hard to read"), next: t("Vyřadit zelenou ze střídání nebo změnit barvu zvýraznění", "Remove green from the rotation or change the highlight colour") },
    ],
    doc: "docs/devshark-21-day-plan.md",
  },
};

const PILLARS = {
  build: t("Stavím veřejně", "Building in public"),
  tip: t("Dev tip", "Dev tip"),
  czech: t("Český tech", "Czech tech"),
  news: t("AI novinka", "AI news"),
} as const;

/** One Threads post a day: date, pillar, topic, posting time and whether it is written ahead for the holidays. */
const THREADS_DAYS: readonly [string, keyof typeof PILLARS, Text, string, boolean][] = [
  ["2026-12-11", "build", t("Připnutý příspěvek: kdo jsem a co tu 21 dní bude", "Pinned post: who I am and what the next 21 days bring"), "09:30", false],
  ["2026-12-12", "tip", t("Jedna věc, kterou mi Claude Code tento týden ušetřil", "One thing Claude Code saved me this week"), "09:30", false],
  ["2026-12-13", "czech", t("Jedna česká digitální služba, která mě tento týden zdržela", "One Czech digital service that slowed me down this week"), "09:30", false],
  ["2026-12-14", "news", t("Novinka dne a co z ní plyne pro vývojáře", "News of the day and what it means for developers"), "09:30", false],
  ["2026-12-15", "build", t("Jak DNESKAi dělá příspěvek od zdroje po obrázek", "How DNESKAi makes a post from source to image"), "09:30", false],
  ["2026-12-16", "news", t("Novinka dne, s čím nesouhlasím", "News of the day and what I disagree with"), "09:30", false],
  ["2026-12-17", "tip", t("Tip z Next.js nebo TypeScriptu z vlastního kódu", "A Next.js or TypeScript tip from my own code"), "09:30", false],
  ["2026-12-18", "news", t("Novinka týdne jednou větou a co s ní udělám", "News of the week in one sentence and what I will do with it"), "09:30", false],
  ["2026-12-19", "build", t("devShark: jak vzniká jedna lekce", "devShark: how one lesson is made"), "09:30", false],
  ["2026-12-20", "tip", t("Jak zadávám práci agentům, aby ji nemusel nikdo opravovat", "How I brief agents so nobody has to fix the work"), "09:30", false],
  ["2026-12-21", "news", t("Novinka dne ve vítězném formátu z týdne 1", "News of the day in week 1's winning format"), "12:00", false],
  ["2026-12-22", "build", t("OwnDashboard: proč si vedu práci ve vlastním nástroji", "OwnDashboard: why I run my work in my own tool"), "12:00", false],
  ["2026-12-23", "news", t("Co se v AI za rok 2026 opravdu změnilo pro běžného vývojáře", "What really changed in AI in 2026 for an ordinary developer"), "12:00", false],
  ["2026-12-24", "czech", t("Krátký vánoční příspěvek", "A short Christmas post"), "09:30", true],
  ["2026-12-25", "tip", t("Nástroj roku", "Tool of the year"), "09:30", true],
  ["2026-12-26", "build", t("NAVIGYM: jedna chyba, ze které jsem se letos poučil", "NAVIGYM: one mistake I learned from this year"), "09:30", true],
  ["2026-12-27", "news", t("Co z letošních AI oznámení se nenaplnilo", "Which of this year's AI announcements did not come true"), "09:30", false],
  ["2026-12-28", "tip", t("Pět věcí, které bych letos v kódu udělal jinak", "Five things I would do differently in code this year"), "09:30", false],
  ["2026-12-29", "news", t("Co čekám od AI v roce 2027 a co ne", "What I expect from AI in 2027 and what I do not"), "09:30", false],
  ["2026-12-30", "build", t("Rok ve čtyřech projektech: co vyšlo a co ne", "The year in four projects: what worked and what did not"), "09:30", false],
  ["2026-12-31", "news", t("Shrnutí 21 dní s čísly a co bude v lednu", "The 21 days in numbers and what January brings"), "09:30", false],
];

/** devShark's planned posts: date, the 16:00 Instagram and Threads post, its ground, the 19:00 Threads post. */
const DEVSHARK_DAYS: readonly [string, string, Text, string][] = [
  ["2026-12-11", "WHERE vs HAVING", t("bílé", "white"), "readonly arrays in TypeScript"],
  ["2026-12-12", "indexOf returns -1", t("černé", "black"), "const does not freeze"],
  ["2026-12-13", "CSS grid: auto-fit columns", t("zelené", "green"), "State updates are batched"],
  ["2026-12-14", "null vs undefined", t("černé", "black"), "Coding task: remove duplicates"],
  ["2026-12-15", "satisfies in TypeScript", t("bílé", "white"), "git commit --amend"],
  ["2026-12-16", "What does CORS protect?", t("černé", "black"), "Promise.race"],
  ["2026-12-17", "Label your inputs", t("bílé", "white"), "defer vs async"],
  ["2026-12-18", "INNER vs LEFT JOIN", t("zelené", "green"), "Array destructuring swap"],
  ["2026-12-19", "parseInt in map", t("bílé", "white"), "NaN === NaN"],
  ["2026-12-20", "position: sticky", t("zelené", "green"), "Derived state"],
  ["2026-12-21", "localStorage vs cookies", t("černé", "black"), "Coding task: FizzBuzz"],
  ["2026-12-22", "Record in TypeScript", t("zelené", "green"), "git restore"],
  ["2026-12-23", "GET vs POST", t("černé", "black"), "try/catch with async"],
  ["2026-12-24", "Focus styles", t("bílé", "white"), "Layout shift"],
  ["2026-12-25", "SQL NULL comparison", t("černé", "black"), "Spread is a shallow copy"],
  ["2026-12-26", "[] + []", t("bílé", "white"), "this in arrow functions"],
  ["2026-12-27", "gap instead of margins", t("zelené", "green"), "Conditional rendering with &&"],
  ["2026-12-28", "Debounce vs throttle", t("bílé", "white"), "Coding task: palindrome"],
  ["2026-12-29", "Discriminated unions", t("zelené", "green"), "git log --oneline"],
  ["2026-12-30", "HTTP caching: ETag", t("černé", "black"), "Semantic buttons and links"],
];

const HOLIDAYS = new Set(["2026-12-24", "2026-12-25", "2026-12-26"]);
/** 25 and 26 December: only the post written ahead goes out, no replies. */
const THREADS_QUIET = new Set(["2026-12-25", "2026-12-26"]);
const isWeekday = (date: string) => { const day = new Date(`${date}T12:00:00Z`).getUTCDay(); return day >= 1 && day <= 5; };

function task(plan: GrowthPlanId, date: string, key: string, time: string | null, title: Text, detail: Text | null = null): GrowthTask {
  return { id: `${plan}:${date}:${key}`, plan, date, time, title, detail };
}

function threadsTasks(): GrowthTask[] {
  const once = (date: string, key: string, title: Text, detail: Text | null = null) => task("threads", date, key, null, title, detail);
  const tasks: GrowthTask[] = [
    once("2026-12-11", "baseline", t("Zapsat výchozí stav profilu", "Record the profile's starting numbers"), t("Počet sledujících a medián zobrazení posledních pěti příspěvků.", "Follower count and the median views of the last five posts.")),
    once("2026-12-11", "bio", t("Nastavit nové bio", "Set the new bio"), t("Stavím AI produkty v Praze. DNESKAi, devShark. Každý den jeden tech nebo AI tip bez balastu.", "Stavím AI produkty v Praze. DNESKAi, devShark. Každý den jeden tech nebo AI tip bez balastu.")),
    once("2026-12-18", "review-week-1", t("Vyhodnotit týden 1", "Review week 1"), t("Formát s nejvíc sledujícími na příspěvek dostane tento týden tři příspěvky. Od pondělí zkusit publikaci ve 12:00.", "The format with the most followers per post gets three posts this week. From Monday, try posting at 12:00.")),
    once("2026-12-23", "holiday-posts", t("Připravit a schválit příspěvky na 24. až 26. 12.", "Write and approve the posts for 24 to 26 December"), t("Vánoční příspěvek, Nástroj roku a NAVIGYM.", "The Christmas post, Tool of the year and NAVIGYM.")),
    once("2026-12-31", "evaluation", t("Vyhodnotit 21 dní a rozhodnout o lednu", "Evaluate the 21 days and decide about January"), t("Podle tabulky vyhodnocení v sekci Plány.", "Using the decision table in Plans.")),
  ];
  for (const [date, pillar, topic, time, prepared] of THREADS_DAYS) {
    const detail = t(`${PILLARS[pillar].cs}: ${topic.cs}`, `${PILLARS[pillar].en}: ${topic.en}`);
    if (prepared) {
      tasks.push(task("threads", date, "post", time, t("Publikovat připravený příspěvek", "Publish the post written ahead"), detail));
    } else {
      tasks.push(task("threads", date, "topic", "08:00", t("Vybrat téma ze tří ranních návrhů", "Pick the topic from the three morning proposals"), detail));
      tasks.push(task("threads", date, "post", time, t("Upravit a publikovat hlavní příspěvek", "Edit and publish the main post"), t("Nejvýš 500 znaků, na konci otázka.", "At most 500 characters, a question at the end.")));
    }
    if (isWeekday(date) && !THREADS_QUIET.has(date)) tasks.push(task("threads", date, "replies", "13:00", t("10 věcných odpovědí u větších účtů v oboru", "10 useful replies on larger accounts in the field"), t("15 minut.", "15 minutes.")));
    tasks.push(task("threads", date, "numbers", "21:30", t("Zapsat čísla dne", "Record the day's numbers"), t("Zobrazení, odpovědi a noví sledující.", "Views, replies and new followers.")));
  }
  return tasks;
}

function devsharkTasks(): GrowthTask[] {
  const once = (date: string, key: string, title: Text, detail: Text | null = null) => task("devshark", date, key, null, title, detail);
  const tasks: GrowthTask[] = [
    once("2026-12-11", "baseline", t("Zapsat výchozí stav obou účtů", "Record both accounts' starting numbers"), t("Sledující, medián zobrazení a sdílení posledních pěti příspěvků na Instagramu i Threads.", "Followers, median views and shares of the last five posts on Instagram and Threads.")),
    once("2026-12-13", "green", t("Zkontrolovat první zelený příspěvek na telefonu", "Check the first green post on a phone"), t("Jsou zvýrazněná slova čitelná?", "Are the highlighted words readable?")),
    once("2026-12-18", "review-week-1", t("Vyhodnotit týden 1", "Review week 1"), t("Tři příspěvky s nejvíc sdíleními a tři s nejvíc odpověďmi. Prohlédnout mřížku profilu po týdnu střídání pozadí.", "The three posts with the most shares and the three with the most replies. Look at the profile grid after a week of rotating grounds.")),
    once("2026-12-18", "caption-test", t("Upravit popisky příspěvků v 19:00 na tento týden", "Edit this week's 19:00 captions"), t("Popisek končí otázkou, na kterou jde odpovědět jedním slovem. Úprava se dělá ve Studiu a příspěvek se po ní vrací ke schválení.", "The caption ends with a question answerable in one word. Edit in the Studio; the post then returns for approval.")),
    once("2026-12-23", "holiday-posts", t("Zkontrolovat příspěvky na 24. až 26. 12.", "Check the posts for 24 to 26 December"), t("Vyjdou samy.", "They go out on their own.")),
    once("2026-12-28", "after-plan", t("Rozhodnout, co vyjde 31. 12. a od 1. 1.", "Decide what goes out on 31 December and from 1 January"), t("Plán končí 30. 12. a generování konceptů je vypnuté.", "The plan ends on 30 December and concept generation is off.")),
    once("2026-12-31", "evaluation", t("Vyhodnotit 21 dní", "Evaluate the 21 days"), t("Podle tabulky vyhodnocení v sekci Plány.", "Using the decision table in Plans.")),
  ];
  for (const [date, instagram, ground, threads] of DEVSHARK_DAYS) {
    if (!HOLIDAYS.has(date)) tasks.push(task("devshark", date, "replies", "20:00", t("Odpovědět na komentáře a odpovědi", "Answer comments and replies"), t("5 minut, Instagram i Threads.", "5 minutes, Instagram and Threads.")));
    tasks.push(task("devshark", date, "numbers", "21:30", t("Zapsat čísla obou příspěvků", "Record both posts' numbers"),
      t(`16:00 ${instagram} (${ground.cs} pozadí), 19:00 ${threads}. Zobrazení, sdílení, uložení, odpovědi, noví sledující.`, `16:00 ${instagram} (${ground.en} ground), 19:00 ${threads}. Views, shares, saves, replies, new followers.`)));
  }
  return tasks;
}

export const GROWTH_TASKS: readonly GrowthTask[] = [...threadsTasks(), ...devsharkTasks()];

/** One-off tasks first, then by time, then Threads before devShark. The order the owner works through a day. */
export function sortGrowthTasks(tasks: readonly GrowthTask[]): GrowthTask[] {
  return [...tasks].sort((a, b) => (a.time ?? "").localeCompare(b.time ?? "") || GROWTH_PLAN_IDS.indexOf(a.plan) - GROWTH_PLAN_IDS.indexOf(b.plan) || a.id.localeCompare(b.id));
}

export function growthTasksForDate(date: string, plan?: GrowthPlanId): GrowthTask[] {
  return sortGrowthTasks(GROWTH_TASKS.filter((item) => item.date === date && (!plan || item.plan === plan)));
}

export function isGrowthPlanDay(date: string): boolean {
  return date >= GROWTH_PLAN_START && date <= GROWTH_PLAN_END;
}

/** The plan's three weeks, each a list of its dates. Week 1 starts on Friday 11 December. */
export function growthPlanWeeks(): string[][] {
  const weeks: string[][] = [[], [], []];
  for (let index = 0; index < 21; index += 1) {
    const day = new Date(Date.UTC(2026, 11, 11 + index));
    weeks[Math.floor(index / 7)]!.push(day.toISOString().slice(0, 10));
  }
  return weeks;
}

export type GrowthProgress = { done: number; total: number; dueDone: number; due: number };

/** `due` counts tasks up to and including `today`, so the owner sees whether he is keeping up, not only the total. */
export function growthProgress(plan: GrowthPlanId, done: ReadonlySet<string>, today: string): GrowthProgress {
  const tasks = GROWTH_TASKS.filter((item) => item.plan === plan);
  const due = tasks.filter((item) => item.date <= today);
  return { done: tasks.filter((item) => done.has(item.id)).length, total: tasks.length, dueDone: due.filter((item) => done.has(item.id)).length, due: due.length };
}

/** Unticked tasks from earlier days, oldest day first and in working order within a day. */
export function growthMissedTasks(done: ReadonlySet<string>, today: string): GrowthTask[] {
  const missed = sortGrowthTasks(GROWTH_TASKS.filter((item) => item.date < today && !done.has(item.id)));
  return missed.sort((a, b) => a.date.localeCompare(b.date));
}
