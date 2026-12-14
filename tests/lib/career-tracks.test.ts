import { describe, expect, it } from "vitest";
import { isOfferTrack, offerTrack, offersOfTrack, titleTrack, trackCounts, type OfferTrack } from "@/lib/jobs/tracks";

/** Synthetic job titles in English and Czech, each with the track Dev jobs files it under. */
const TITLES: [string, OfferTrack][] = [
  // Role words mixed with AI, a stack or a leaning.
  ["Fullstack AI Developer", "ai"],
  ["Senior Frontend Engineer (Gateway, AI-assisted delivery)", "frontend"],
  ["Full-Stack Developer (Frontend heavy)", "fullstack"],
  ["React vývojářka", "frontend"],
  ["Backend Developer (Kotlin)", "fullstack"],
  ["Forward Deployed Specialist", "ai"],
  ["Growth Product Engineer", "fullstack"],
  ["Programátor chatbota - Python, ML, LLM", "ai"],
  // AI roles.
  ["Senior AI Engineer", "ai"],
  ["Applied AI Engineer", "ai"],
  ["Senior ML Engineer", "ai"],
  ["Machine Learning Engineer (Prague)", "ai"],
  ["LLM Engineer", "ai"],
  ["Agentic Systems Engineer", "ai"],
  ["Software Engineer, AI Agents", "ai"],
  ["AI Builder", "ai"],
  ["GenAI Developer", "ai"],
  ["AI/ML Platform Engineer", "ai"],
  ["AI-native Software Engineer", "ai"],
  ["Vývojář umělé inteligence", "ai"],
  ["Specialista na umělou inteligenci", "ai"],
  ["Programátor AI agentů", "ai"],
  ["Forward-Deployed Software Engineer", "ai"],
  ["Deep Learning Researcher", "ai"],
  ["Machine-learning Engineer", "ai"],
  ["Specialista strojového učení", "ai"],
  ["LLMOps Engineer", "ai"],
  ["Prompt Engineer", "ai"],
  ["Data Scientist", "ai"],
  ["Computer Vision Engineer", "ai"],
  ["AI Products Engineer", "ai"],
  // AI only as the way of working, next to another role.
  ["Frontend Engineer (AI-first development)", "frontend"],
  ["Fullstack Developer, AI-assisted", "fullstack"],
  ["React Developer with AI tools", "frontend"],
  ["Backend Engineer (AI-powered workflows)", "fullstack"],
  ["Frontend vývojář s AI", "frontend"],
  ["Python Developer (AI-driven tooling)", "fullstack"],
  // AI as the domain or the employer, next to another role.
  ["Frontend Engineer, AI tooling", "frontend"],
  ["Frontend Engineer, AI Products", "frontend"],
  ["Frontend Developer @ Example.ai", "frontend"],
  ["Frontend Engineer \u2013 AI-first company", "frontend"],
  ["React Developer at an AI startup", "frontend"],
  ["Frontend vývojář do AI firmy", "frontend"],
  // Fullstack.
  ["Fullstack Engineer (React, Node)", "fullstack"],
  ["Full Stack Web Developer", "fullstack"],
  ["Senior Full-stack Engineer", "fullstack"],
  ["Fullstack vývojář", "fullstack"],
  ["Fullstackový programátor (React, .NET)", "fullstack"],
  // A frontend framework next to a backend stack is a fullstack role, unless the title says frontend.
  ["Product Engineer (TS, Node, Vue)", "fullstack"],
  ["Angular and NestJS Engineer", "fullstack"],
  ["React/Node Developer", "fullstack"],
  ["Vue.js a PHP vývojář", "fullstack"],
  ["React Developer (Python, Django)", "fullstack"],
  ["Frontend Engineer (React, Node.js gateway)", "frontend"],
  // Frontend.
  ["Senior Frontend Engineer", "frontend"],
  ["Front-end Developer", "frontend"],
  ["Front End Engineer", "frontend"],
  ["Frontendový vývojář", "frontend"],
  ["React Engineer", "frontend"],
  ["React.js Developer", "frontend"],
  ["Vue.js Developer", "frontend"],
  ["Angular Developer", "frontend"],
  ["Next.js Engineer", "frontend"],
  ["UI Developer", "frontend"],
  ["UI vývojář", "frontend"],
  ["Kodér", "frontend"],
  ["HTML kodérka", "frontend"],
  ["Nuxt Developer", "frontend"],
  // Typographic hyphens read as plain ones.
  ["Front\u2011end Developer", "frontend"],
  ["Front\u2010end Developer", "frontend"],
  ["Full\u2011stack Engineer (Frontend heavy)", "fullstack"],
  // Backend and everything else belong to Fullstack.
  ["Backend Developer", "fullstack"],
  ["Back-end Engineer (Go)", "fullstack"],
  ["Software Engineer", "fullstack"],
  ["Platform Engineer", "fullstack"],
  ["Java Developer", "fullstack"],
  ["JavaScript Developer", "fullstack"],
  ["Programátor PHP", "fullstack"],
  ["Vývojář .NET", "fullstack"],
  ["HTML Developer", "fullstack"],
  ["Agentura hledá vývojáře", "fullstack"],
  ["", "fullstack"],
];

describe("titleTrack", () => {
  it.each(TITLES)("files %j under %s", (title, track) => {
    expect(titleTrack(title)).toBe(track);
  });

  it("ignores case, accents and spacing", () => {
    expect(titleTrack("  FRONTEND   developer ")).toBe("frontend");
    expect(titleTrack("vyvojar UMELE inteligence")).toBe("ai");
  });
});

describe("offerTrack", () => {
  it("takes the stored track first, else the title's", () => {
    expect(offerTrack({ title: "React Engineer", track: "ai" })).toBe("ai");
    expect(offerTrack({ title: "React Engineer", track: null })).toBe("frontend");
    expect(offerTrack({ title: "React Engineer" })).toBe("frontend");
    // An unknown value, as a newer agent might write before the app knows it, falls back to the title.
    expect(offerTrack({ title: "React Engineer", track: "backend" })).toBe("frontend");
  });

  it("knows only the three tracks", () => {
    expect(["fullstack", "frontend", "ai"].every(isOfferTrack)).toBe(true);
    expect(["backend", "AI", "", null, undefined, 3].some(isOfferTrack)).toBe(false);
  });
});

describe("trackCounts and offersOfTrack", () => {
  const offers = [
    { id: "1", title: "Fullstack Engineer" },
    { id: "2", title: "React Engineer" },
    { id: "3", title: "Frontend Developer", track: "ai" },
    { id: "4", title: "Backend Developer" },
    { id: "5", title: "Senior Frontend Engineer" },
  ];

  it("counts every offer once, under its track", () => {
    expect(trackCounts(offers)).toEqual({ fullstack: 2, frontend: 2, ai: 1 });
    expect(trackCounts([])).toEqual({ fullstack: 0, frontend: 0, ai: 0 });
  });

  it("keeps the given order within a track", () => {
    expect(offersOfTrack(offers, "fullstack").map((offer) => offer.id)).toEqual(["1", "4"]);
    expect(offersOfTrack(offers, "frontend").map((offer) => offer.id)).toEqual(["2", "5"]);
    expect(offersOfTrack(offers, "ai").map((offer) => offer.id)).toEqual(["3"]);
  });
});
