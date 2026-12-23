// Stand-in used only until the PROGRESSION thread's src/services/auth.js exists.
const msg = 'The account server is not part of this build yet. Your progress is saved on this device.';
export async function register() {
  throw new Error(msg);
}
export async function login() {
  throw new Error(msg);
}
export async function logout() {}
export async function getSession() {
  return null;
}
export async function serverStatus() {
  return { online: false };
}
