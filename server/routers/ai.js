import { z } from "zod";
import { publicProcedure, router } from "../_core/trpc";
import { grammarCheck, rewriteText, autoSummary } from "../../shared/aiTools.js";
import { generateOutline, formatCitation, similarityHint, generateDocument, polishDocumentStructure } from "../../shared/aiTools.js";

const DOC_SYSTEM = `You are RogbaDox AI, an expert professional document writer and editor.
Write polished, publish-ready documents: clear title, logical heading hierarchy (Markdown # for the title, ## for sections, ### for subsections), short focused paragraphs, bullet lists where they aid scanning, and a confident professional tone.
Rules: never invent facts, names, dates, statistics, or references. Where personal or unknown details are needed, insert a clear placeholder in [square brackets]. Keep the writer's meaning and facts intact when editing. Use consistent spelling and punctuation. Avoid em dashes. Return only the document text, with no preamble, explanation, or code fences.`;

async function tryLLM(system, user, maxTokens = 800, temperature = 0.4) {
  try {
    const mod = await import("../_core/llm.js");
    if (!mod.invokeLLM) return null;
    const res = await mod.invokeLLM({
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      maxTokens,
      temperature,
    });
    const text = res?.choices?.[0]?.message?.content;
    if (typeof text === "string" && text.trim()) return text.trim();
    return null;
  } catch {
    return null;
  }
}

export const aiRouter = router({
  grammar: publicProcedure.input(z.object({
    text: z.string().min(1).max(20000),
    tone: z.enum(["formal", "friendly", "none"]).optional().default("formal"),
  })).mutation(async ({ input }) => {
    const llm = await tryLLM(
      DOC_SYSTEM + " Proofread the text: fix spelling, grammar, punctuation, capitalisation, and paragraph structure, and apply the requested tone without changing facts. Return ONLY valid JSON: {\"fixed\": \"...\", \"issues\": [{\"type\":\"...\",\"original\":\"...\",\"suggestion\":\"...\"}]}",
      `Tone: ${input.tone}\nText:\n${input.text.slice(0, 8000)}`,
      1200
    );
    if (llm) {
      try {
        const start = llm.indexOf("{");
        const parsed = JSON.parse(llm.slice(start));
        if (parsed.fixed) return { fixed: parsed.fixed, issues: parsed.issues || [], source: "ai" };
      } catch { /* fall through */ }
    }
    const r = grammarCheck(input.text, { tone: input.tone === "none" ? "formal" : input.tone });
    return { ...r, source: "offline" };
  }),

  rewrite: publicProcedure.input(z.object({
    text: z.string().min(1).max(20000),
    mode: z.enum(["professional", "shorter", "clearer"]).optional().default("professional"),
  })).mutation(async ({ input }) => {
    const llm = await tryLLM(
      DOC_SYSTEM + ` Rewrite the text to be more ${input.mode}, with professional structure: a clear opening, logical flow, strong verbs, and tidy headings or lists if the original has them. Keep every fact, name, and number unchanged, in the same language.`,
      input.text.slice(0, 8000), 1200
    );
    if (llm) return { text: llm, source: "ai" };
    return { text: rewriteText(input.text, input.mode), source: "offline" };
  }),

  summarize: publicProcedure.input(z.object({
    text: z.string().min(1).max(30000),
    sentences: z.number().min(1).max(8).optional().default(4),
  })).mutation(async ({ input }) => {
    const llm = await tryLLM(
      DOC_SYSTEM + ` Write a concise executive summary in ${input.sentences} sentences or fewer: purpose first, then key points, then the conclusion or call to action. Do not add information that is not in the text.`,
      input.text.slice(0, 10000), 600
    );
    if (llm) return { text: llm, source: "ai" };
    return { text: autoSummary(input.text, input.sentences), source: "offline" };
  }),

  outline: publicProcedure.input(z.object({
    topic: z.string().min(1).max(300),
    docType: z.string().optional().default("proposal"),
  })).mutation(async ({ input }) => {
    const llm = await tryLLM(
      DOC_SYSTEM + ` Create a professional ${input.docType} outline for the topic: a title, numbered ## section headings in a logical order, and under each heading 2 to 3 short bullet prompts saying exactly what to write there.`,
      input.topic, 800
    );
    if (llm) return { text: llm, source: "ai" };
    return { text: generateOutline(input.topic, input.docType), source: "offline" };
  }),

  cite: publicProcedure.input(z.object({
    raw: z.string().min(1).max(2000),
    style: z.enum(["apa", "mla", "harvard"]).optional().default("apa"),
  })).mutation(async ({ input }) => {
    const llm = await tryLLM(
      DOC_SYSTEM + ` Format this raw reference into correct ${input.style.toUpperCase()} citation style. Do not invent missing details; use [n.d.] or a bracketed placeholder where a detail is absent.`,
      input.raw, 300
    );
    if (llm) return { text: llm, source: "ai" };
    return { text: formatCitation(input.raw, input.style), source: "offline" };
  }),

  generateDocument: publicProcedure.input(z.object({
    topic: z.string().min(1).max(500),
    docType: z.enum(["proposal", "report", "thesis", "letter", "cv", "essay"]).optional().default("proposal"),
    details: z.string().max(8000).optional().default(""),
    tone: z.enum(["professional", "formal", "friendly"]).optional().default("professional"),
    length: z.enum(["short", "standard", "detailed"]).optional().default("standard"),
  })).mutation(async ({ input }) => {
    const lengthGuide = { short: "about 400 to 600 words", standard: "about 800 to 1200 words", detailed: "about 1500 to 2200 words" }[input.length];
    const llm = await tryLLM(
      DOC_SYSTEM + ` Write a complete ${input.docType} in a ${input.tone} tone, ${lengthGuide}. Structure it with a title and ## section headings appropriate to a ${input.docType}, an opening that states the purpose, well developed body sections, and a strong closing with a clear next step. Use the writer's details below where provided; use [bracketed placeholders] for anything personal or unknown instead of inventing it.`,
      `Topic or title: ${input.topic}\n\nWriter's details and notes:\n${input.details || "(none provided)"}`,
      input.length === "detailed" ? 3500 : 2200,
      0.55
    );
    if (llm) return { text: polishDocumentStructure(llm), source: "ai" };
    const draft = generateDocument(input.topic, input.docType);
    const withDetails = input.details.trim()
      ? draft + "\n\n## Your Notes\n\n" + polishDocumentStructure(input.details)
      : draft;
    return { text: withDetails, source: "offline", note: "Offline draft scaffold. Set BUILT_IN_FORGE_API_KEY on the server for full AI writing." };
  }),

  similarity: publicProcedure.input(z.object({
    text: z.string().min(1).max(30000),
  })).mutation(async ({ input }) => {
    return { ...similarityHint(input.text), source: "offline", note: "Heuristic hint only — not a real plagiarism check." };
  }),
});
