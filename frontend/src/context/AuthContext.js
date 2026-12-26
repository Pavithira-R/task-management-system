import { createContext } from 'react';

/** Holds the logged-in user, the access token and the auth actions. Provided by AuthProvider. */
export const AuthContext = createContext(null);
