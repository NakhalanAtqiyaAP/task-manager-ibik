import { GuestModeContext } from './guestModeContext';

export function GuestModeProvider({ isGuest, children }) {
  return (
    <GuestModeContext.Provider value={isGuest}>
      {children}
    </GuestModeContext.Provider>
  );
}
