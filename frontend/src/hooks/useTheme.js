import { useContext } from 'react';
import { ThemeContext } from '../context/ThemeContext';

/** Returns { isDarkMode, toggleTheme }. Must be used inside ThemeProvider. */
export const useTheme = () => {
  return useContext(ThemeContext);
};
