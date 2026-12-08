const SERVER_ERROR_MESSAGE = 'The server could not complete your request. Please try again later.';

export async function safeReadJson(response) {
  let payload;
  try {
    payload = JSON.parse(await response.text());
  } catch {
    throw new Error(SERVER_ERROR_MESSAGE);
  }

  if (response.status >= 500) throw new Error(SERVER_ERROR_MESSAGE);
  return payload;
}
