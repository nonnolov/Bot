export async function accountUsername(user: {username:string} | null, id:string, fetchUser:(id:string)=>Promise<{username:string}>):Promise<string> {
  if (user) return user.username;
  try { return (await fetchUser(id)).username; } catch { return id; }
}
