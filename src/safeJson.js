export async function safeReadJson(response) {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    const snippet = text.trim().slice(0, 80).replace(/\s+/g, ' ');
    throw new Error(
      response.ok
        ? `Expected JSON but received non-JSON response: ${snippet}`
        : `Request failed (${response.status}): ${snippet || response.statusText}`
    );
  }
}
