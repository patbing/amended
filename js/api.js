// All Pollinations calls go through here. The key comes from <polli-connect>;
// the page never asks for one.
const BASE = "https://gen.pollinations.ai";

export const connect = () => document.querySelector("polli-connect");
export const signedIn = () => Boolean(connect()?.apiKey);

async function post(path, body, signal) {
    const key = connect()?.apiKey;
    if (!key) throw new Error("Connect your Pollinations account first.");
    const response = await fetch(BASE + path, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal,
    });
    if (response.ok) return response;
    const detail = await response.json().catch(() => null);
    const message = detail?.error?.message ?? `Pollinations answered ${response.status}.`;
    if (response.status === 401) throw new Error("Your sign-in ended. Connect again to continue.");
    if (response.status === 402) throw new Error("Your balance or this app's budget ran out.");
    if (response.status === 429) throw new Error("Too many requests. Wait a few seconds and try again.");
    throw new Error(message);
}

/** One chat reply parsed as JSON. `messages` must ask for JSON. */
export async function chatJson(model, messages, options = {}) {
    const { signal, ...rest } = options;
    const response = await post("/v1/chat/completions", { model, messages, response_format: { type: "json_object" }, ...rest }, signal);
    const text = (await response.json()).choices?.[0]?.message?.content ?? "";
    try {
        return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    } catch {
        throw new Error("The model did not answer in the expected form. Try again.");
    }
}

/** Embeds many texts in one request. Returns vectors in input order. */
export async function embed(model, texts, signal) {
    const response = await post("/v1/embeddings", { model, input: texts }, signal);
    return (await response.json()).data.sort((a, b) => a.index - b.index).map((item) => item.embedding);
}

/** Speech as an object URL. Revoke it when the clip is no longer needed. */
export async function speak(model, input, voice, signal) {
    const response = await post("/v1/audio/speech", { model, input, voice, response_format: "mp3" }, signal);
    return URL.createObjectURL(await response.blob());
}
