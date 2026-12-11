export async function postApi(path, payload) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload || {}),
    cache: "no-store",
    credentials: "same-origin",
  });
  let result;
  try {
    result = await response.json();
  } catch {
    throw new Error("O Radar não respondeu corretamente. Tente novamente.");
  }
  if (!response.ok) throw new Error(result.error || "Sem conexão com o Radar.");
  return result;
}
