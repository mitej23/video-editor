export async function request(url: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, init && { ...init, headers: { ...init.headers, "x-trip": "1" } }).catch(() => { throw new Error("Trip Studio is not running. Start it again with npm start."); });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Something went wrong.");
  return res;
}
export const api = async <T,>(url: string, body?: unknown): Promise<T> =>
  (await request(`/api/projects${url}`, body === undefined ? undefined : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
export const nameOf = (file: string) => file.split("/").at(-1)!;
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;
