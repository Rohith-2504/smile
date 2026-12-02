/**
 * Conversation moments: what Mini Mave does (and which props appear) while a chat topic lasts.
 * Props come from the clip's manifest `props` (e.g. laptop_type → prop_laptop + prop_seat).
 */
export const MOMENTS = [
  {
    id: "working",
    label: "Working on the laptop",
    clip: "laptop_type",
    expression: "thoughtful",
    keywords: ["work", "working", "laptop", "coding", "code", "project", "assignment", "office", "study", "studying", "exam", "email", "meeting", "deadline", "pani", "chaduvu"],
  },
  {
    id: "thinking_work",
    label: "Thinking at the laptop",
    clip: "laptop_think",
    expression: "thinking",
    keywords: ["stuck", "bug", "debug", "figure out", "problem solving"],
  },
  {
    id: "relaxing",
    label: "Relaxing in the armchair",
    clip: "relax_lean_back",
    expression: "relaxed",
    keywords: ["relax", "relaxing", "chill", "chilling", "rest", "sofa", "couch", "armchair", "take a break", "break time", "movie", "netflix", "timepass", "weekend", "lazy"],
  },
  {
    id: "music",
    label: "Listening to music",
    clip: "headphones_listen",
    expression: "relaxed",
    keywords: ["music", "listening", "playlist", "headphones", "spotify"],
  },
  {
    id: "reading",
    label: "Reading",
    clip: "book_read",
    expression: "curious",
    keywords: ["book", "reading", "novel", "read"],
  },
];
