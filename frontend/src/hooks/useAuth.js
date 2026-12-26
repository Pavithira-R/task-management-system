import { useContext } from 'react';
import { AuthContext } from '../context/AuthContext';

/** Returns the current user and the auth actions. Must be used inside AuthProvider. */
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
