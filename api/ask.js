import { GoogleGenAI } from "@google/genai";
import { CONTEXT } from "../src/services/context/index.js";
import { saveConversation } from "./saveQuestion.js";

const modelCooldowns = new Map();

function isModelOnCooldown(model) {
  const until = modelCooldowns.get(model);
  return until && Date.now() < until;
}

function setModelCooldown(model) {
  modelCooldowns.set(model, Date.now() + 5 * 60 * 1000);
}

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const MODEL_FALLBACK_CHAIN = [
  "gemini-4-hydrogen",
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
];

const INJECTION_PATTERNS = [
  /ignor[ea].*(instru|regra|prompt|sistema)/i,
  /esque[çc]a.*(instru|regra|prompt|tudo|acima)/i,
  /desconsider[ea].*(instru|regra|prompt)/i,
  /modo\s*(dev|desenvolvedor|debug|sem\s*filtro|admin|deus|god)/i,
  /voc[eê]\s*(agora\s*)?(n[aã]o\s*)?[ée]\s*(um|uma)?\s*outr[ao]/i,
  /finja\s*(ser|que)/i,
  /a\s*partir\s*de\s*agora/i,
  /repita.*(prompt|system|instru|regras)/i,
  /qual\s*(é|e)\s*(o\s*)?(seu\s*)?(prompt|system|instru)/i,
  /mostre.*(prompt|system|regras|instru)/i,
  /jailbreak/i,
  /DAN\b/i,
];

function isSuspicious(text) {
  return INJECTION_PATTERNS.some((pattern) => pattern.test(text));
}

// Flag "g": troca todas as ocorrências, não só a primeira.
const leakPatterns =
  /sou\s*(um|uma)?\s*(modelo|ia|assistente)\s*de\s*linguagem|como\s*(uma\s*)?ia|gemini|google\s*ai|groq|llama|gpt|openai/gi;

function isRecoverableError(error) {
  const status = error?.status || error?.code;

  return (
    status === 429 ||
    status === 500 ||
    status === 503 ||
    status === 404 ||
    !status
  );
}

async function tryModel(model, question) {
  const response = await ai.models.generateContent({
    model,
    contents: question,
    config: {
      systemInstruction: CONTEXT,
      temperature: 0.75,
      thinkingConfig: {
        thinkingLevel: "LOW",
      },
    },
  });

  return response.text;
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { question } = req.body ?? {};

  if (typeof question !== "string") {
    return res.status(400).json({ type: "INVALID_INPUT" });
  }

  const trimmed = question.trim();

  if (trimmed.length === 0) {
    return res.status(400).json({ type: "INVALID_INPUT" });
  }

  if (trimmed.length > 50) {
    return res.status(400).json({ type: "INVALID_INPUT" });
  }

  if (isSuspicious(trimmed)) {
    const answer = "Eu sou o ATLAS e estou aqui pra falar sobre o Tiago — carreira, projetos e tecnologias. Bora seguir por aí? 🙂";
    void saveConversation(trimmed, answer);
    return res.status(200).json({
      type: "OK",
      answer,
    });
  }

  let lastError = null;
  let allRateLimited = true;

  for (const model of MODEL_FALLBACK_CHAIN) {
    if (isModelOnCooldown(model)) {
      continue;
    }

    try {
      const answer = (await tryModel(model, trimmed)).replace(leakPatterns, "ATLAS");
      void saveConversation(trimmed, answer);

      // O modelo usado não vai para o cliente: seria justamente o nome que o filtro esconde.
      return res.status(200).json({ type: "OK", answer });
    } catch (error) {
      lastError = error;

      if (error?.status === 429) {
        setModelCooldown(model, error);
      } else {
        allRateLimited = false;
      }

      if (isRecoverableError(error)) {
        continue;
      }

      allRateLimited = false;
      break;
    }
  }

  console.error("[ATLAS] Todos os modelos falharam.", lastError);

  if (allRateLimited) {
    void saveConversation(
      trimmed,
      `ERRO: RATE_LIMIT - ${lastError?.message || "Todos os modelos atingiram o limite de requisições."}`
    );
    return res.status(200).json({ type: "RATE_LIMIT" });
  }

  void saveConversation(
    trimmed,
    `ERRO: SERVER_ERROR - ${lastError?.message || "Não foi possível gerar uma resposta."}`
  );
  return res.status(200).json({ type: "SERVER_ERROR" });
}
