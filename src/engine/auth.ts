import usersData from '../data/users.json';

export interface PortalAuthResult {
  ok: boolean;
  displayName?: string;
  error?: string;
}

export function authenticatePortal(username: string, password: string): PortalAuthResult {
  const trimmedUser = username.trim();
  const trimmedPass = password.trim();
  if (!trimmedUser || !trimmedPass) {
    return { ok: false, error: 'Username and password are required.' };
  }
  const match = usersData.portalAccounts.find(
    (acc) => acc.username === trimmedUser && acc.password === trimmedPass
  );
  if (!match) {
    return {
      ok: false,
      error: 'Authentication failed. Invalid username or passphrase for WCPL Staff Portal.',
    };
  }
  return { ok: true, displayName: match.displayName };
}
