import { PROVIDERS, getProviderApiKey } from "../types";
import { createLinkedAbort, cancelledProviderRequestError } from "../requestAbort.mjs";

/**
 * Calls Google Gemini REST API.
 */
export async function generateGemini(prompt, modelOverride = null, config = {}) {
  const apiKey = getProviderApiKey("gemini", config);
  if (!apiKey) {
    throw new Error("Gemini API key is not configured (missing key settings).");
  }

  const model = modelOverride || config.modelName || PROVIDERS.gemini.defaultModel || "gemini-2.0-flash";

  // Attempt generating JSON response first
  try {
    return await makeGeminiRequest(prompt, model, apiKey, true, config.maxTokens, config.signal, config.thinkingBudget);
  } catch (jsonErr) {
    const errorMsg = jsonErr.message || "";
    // If the error message suggests responseMimeType is not supported, or it is a 400 parameter error, retry in text mode
    if (
      errorMsg.includes("response_mime_type") ||
      errorMsg.includes("mime") ||
      errorMsg.includes("MIME") ||
      errorMsg.includes("JSON") ||
      errorMsg.includes("400")
    ) {
      try {
        return await makeGeminiRequest(prompt, model, apiKey, false, config.maxTokens, config.signal, config.thinkingBudget);
      } catch (textErr) {
        throw new Error(`Gemini request failed: ${textErr.message}`);
      }
    }
    throw jsonErr;
  }
}

async function makeGeminiRequest(prompt, model, apiKey, useJsonMode, maxTokens, signal = null, thinkingBudget = null) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

  const body = {
    contents: [
      {
        parts: [
          {
            text: prompt
          }
        ]
      }
    ],
    generationConfig: {
      temperature: 0.2,
      maxOutputTokens: maxTokens || 3000
    }
  };

  // Gemini 2.5 "thinking" tokens are charged against maxOutputTokens.
  // Unbounded thinking can consume the whole budget and truncate the
  // visible JSON mid-string (finishReason MAX_TOKENS), so structured
  // callers pass an explicit bound. Older models reject thinkingConfig.
  if (String(model).includes("2.5") && Number.isFinite(Number(thinkingBudget))) {
    body.generationConfig.thinkingConfig = { thinkingBudget: Number(thinkingBudget) };
  }

  if (useJsonMode) {
    body.generationConfig.responseMimeType = "application/json";
  }

  const abort = createLinkedAbort({ signal, timeoutMs: 50_000 });

  let resp;
  try {
    resp = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body),
      signal: abort.signal
    });
  } catch (err) {
    if (err.name === "AbortError") {
      if (abort.cancelled()) throw cancelledProviderRequestError();
      throw new Error("Request to Gemini API timed out after 50 seconds.");
    }
    throw err;
  } finally {
    abort.cleanup();
  }

  if (!resp.ok) {
    let errorDetails = "";
    try {
      const errorJson = await resp.json();
      errorDetails = errorJson?.error?.message || JSON.stringify(errorJson);
    } catch {
      errorDetails = await resp.text();
    }
    throw new Error(`Gemini API response failed (HTTP ${resp.status}): ${errorDetails}`);
  }

  const data = await resp.json();
  const candidate = data?.candidates?.[0];
  if (candidate?.finishReason === "MAX_TOKENS") {
    throw new Error("Gemini response was truncated because the output token limit was reached. Retry the destination.");
  }
  const rawText = (candidate?.content?.parts || []).filter((part) => !part?.thought).map((part) => part?.text || "").join("");

  if (!rawText) {
    throw new Error("Empty candidate response returned by Gemini API.");
  }

  return rawText;
}
