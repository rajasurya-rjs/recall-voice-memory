import type { Memory, MemoryType, Segment, Session } from "./types";
import { resolveDue } from "./dates";
import { splitSentences } from "./segments";

// Clearly labelled sample data so the demo works with no microphone or API keys.
// Memories below were written by hand from the sample transcripts; every quote is
// verbatim from its segment.

interface SeedSession {
  id: string;
  title: string;
  type: Session["type"];
  course: string | null;
  daysAgo: number;
  hour: number;
  transcript: string;
  memories: { type: MemoryType; text: string; quote: string }[];
}

const SEEDS: SeedSession[] = [
  {
    id: "sample_dbms_lecture",
    title: "DBMS lecture: Normalization",
    type: "lecture",
    course: "Database Management Systems",
    daysAgo: 2,
    hour: 10,
    transcript:
      "Today we discussed normalization. Assignment 3 must be submitted by Friday. It should be handwritten and must include at least three examples of 3NF. The quiz will happen on Thursday and will cover chapters 4 and 5. Also, revise functional dependencies. I need to ask the professor why BCNF is stricter than 3NF.",
    memories: [
      { type: "deadline", text: "DBMS Assignment 3 is due Friday.", quote: "Assignment 3 must be submitted by Friday" },
      { type: "instruction", text: "Assignment 3 must be handwritten and include at least three examples of 3NF.", quote: "It should be handwritten and must include at least three examples of 3NF" },
      { type: "deadline", text: "DBMS quiz on Thursday, covering chapters 4 and 5.", quote: "The quiz will happen on Thursday and will cover chapters 4 and 5" },
      { type: "instruction", text: "Revise functional dependencies.", quote: "revise functional dependencies" },
      { type: "question", text: "Ask the professor why BCNF is stricter than 3NF.", quote: "I need to ask the professor why BCNF is stricter than 3NF" },
      { type: "fact", text: "The lecture covered normalization.", quote: "Today we discussed normalization" },
    ],
  },
  {
    id: "sample_dbms_tutorial",
    title: "DBMS tutorial: BCNF",
    type: "lecture",
    course: "Database Management Systems",
    daysAgo: 1,
    hour: 14,
    transcript:
      "During the tutorial, we discussed BCNF again. The professor explained that every determinant should be a candidate key. Also, there may be a question on functional dependencies in the endsem.",
    memories: [
      { type: "fact", text: "In BCNF, every determinant must be a candidate key.", quote: "every determinant should be a candidate key" },
      { type: "fact", text: "There may be an endsem question on functional dependencies.", quote: "there may be a question on functional dependencies in the endsem" },
    ],
  },
  {
    id: "sample_thought",
    title: "Thought: notes for Rohan",
    type: "thought",
    course: null,
    daysAgo: 0,
    hour: 9,
    transcript:
      "Okay, quick thought. I told Rohan I'll send him the OS notes tonight. Also, idea for the hackathon: an app that remembers what professors say.",
    memories: [
      { type: "commitment", text: "Send Rohan the OS notes tonight.", quote: "I told Rohan I'll send him the OS notes tonight" },
      { type: "idea", text: "Hackathon idea: an app that remembers what professors say.", quote: "idea for the hackathon: an app that remembers what professors say" },
    ],
  },
];

export function buildSeed(): { sessions: Session[]; segments: Segment[]; memories: Memory[] } {
  const sessions: Session[] = [];
  const segments: Segment[] = [];
  const memories: Memory[] = [];

  for (const s of SEEDS) {
    const d = new Date();
    d.setDate(d.getDate() - s.daysAgo);
    d.setHours(s.hour, 0, 0, 0);
    const createdAt = d.toISOString();
    sessions.push({
      id: s.id,
      title: s.title,
      type: s.type,
      course: s.course,
      status: "ready",
      audioFile: null,
      audioMime: null,
      durationMs: 0,
      marksMs: [],
      transcriptSource: "sample",
      extractor: null,
      sample: true,
      createdAt,
    });
    const segs = splitSentences(s.transcript).map((text, idx) => ({
      id: `${s.id}_seg${idx}`,
      sessionId: s.id,
      idx,
      text,
      startMs: null,
      endMs: null,
      confidence: null,
    }));
    segments.push(...segs);
    s.memories.forEach((m, i) => {
      const seg = segs.find((g) => g.text.toLowerCase().includes(m.quote.toLowerCase()));
      const due = m.type === "deadline" || m.type === "commitment" ? resolveDue(m.quote, createdAt) : null;
      memories.push({
        id: `${s.id}_m${i}`,
        sessionId: s.id,
        segmentId: seg?.id ?? null,
        type: m.type,
        text: m.text,
        originalText: m.text,
        quote: m.quote,
        startMs: null,
        dueAt: due?.dueAt ?? null,
        dueText: due?.dueText ?? null,
        confidence: 0.95,
        status: "open",
        editedByUser: false,
        createdAt,
        updatedAt: createdAt,
      });
    });
  }
  return { sessions, segments, memories };
}

export const SAMPLE_LECTURE_TEXT =
  "Okay everyone, quick announcements before we start. Assignment four is due next Monday, typed, maximum two pages. Lab record submission is on Wednesday. Today we covered transactions and ACID properties. I'll send Priya the lab slot details tomorrow. I need to ask ma'am whether the viva covers chapter 6.";
