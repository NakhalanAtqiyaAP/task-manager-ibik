import { useContext } from 'react';
import toast from 'react-hot-toast';
import { GuestModeContext } from './guestModeContext';

export const useGuestMode = () => useContext(GuestModeContext);

export function warnGuestReadOnly() {
  toast.error('Mode Guest aktif: perubahan data tidak diizinkan.', {
    position: 'top-center',
    className: 'border-4 border-black rounded-none font-black bg-yellow-400 text-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]'
  });
}
