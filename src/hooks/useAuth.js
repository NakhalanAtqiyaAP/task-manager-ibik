import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import toast from 'react-hot-toast';

const sanitizeStudent = (student) => {
  if (!student) return null;
  const { password: _removedPassword, ...safeStudent } = student;
  return safeStudent;
};

export function useAuth() {
  const [session, setSession] = useState(null);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [currentUser, setCurrentUser] = useState(null);
  const [showOAuthBooting, setShowOAuthBooting] = useState(false);
  const [oauthBootUserName, setOAuthBootUserName] = useState('');

  useEffect(() => {
    const handleSession = async (currentSession, shouldBoot = false) => {
      if (!currentSession) {
        setSession(null);
        setIsAuthorized(false);
        setCurrentUser(null);
        setIsCheckingAuth(false);
        return;
      }

      const oauthBootRequest = shouldBoot || !!localStorage.getItem('oauth_booting');
      if (oauthBootRequest) {
        localStorage.removeItem('oauth_booting');
      }

      try {
        const userEmail = currentSession.user.email;
        const { data: student, error } = await supabase
          .from('students')
          .select('*')
          .eq('email', userEmail)
          .single();

        if (error) {
          console.error('Student lookup failed:', error);
          throw error;
        }

        if (student) {
          const safeStudent = sanitizeStudent(student);
          setSession(currentSession);
          setIsAuthorized(true);
          setCurrentUser(safeStudent);

          if (oauthBootRequest) {
            setOAuthBootUserName(safeStudent.nama || userEmail || 'Pengguna');
            setShowOAuthBooting(true);

            setTimeout(() => {
              setShowOAuthBooting(false);
              setIsCheckingAuth(false);
            }, 5000);
          }

          const lastLogin = localStorage.getItem('last_log_at');
          const now = new Date().getTime();
          if (safeStudent.role !== 'guest' && (!lastLogin || now - lastLogin > 60000)) {
            await supabase.from('login_history').insert([
              { student_id: safeStudent.id, email: userEmail, login_method: currentSession.user.app_metadata?.provider || 'password' }
            ]);
            localStorage.setItem('last_log_at', now);
          }
        } else {
          await supabase.auth.signOut();
          toast.error('Email tidak terdaftar!', {
            position: 'top-center',
            className: 'border-4 border-black rounded-none font-black bg-red-500 text-white shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]'
          });
          setSession(null);
          setIsAuthorized(false);
          setCurrentUser(null);
        }
      } catch (error) {
        console.error('handleSession error:', error);
        setSession(null);
        setIsAuthorized(false);
        setCurrentUser(null);
      } finally {
        if (!oauthBootRequest) {
          setIsCheckingAuth(false);
        }
      }
    };

    const initAuth = async () => {
      try {
        const manualUser = localStorage.getItem('manual_auth_user');

        if (manualUser) {
          const parsed = JSON.parse(manualUser);
          if (parsed && (parsed.id || parsed.nim || parsed.email)) {
            const safeParsed = sanitizeStudent(parsed);
            if ('password' in parsed) {
              localStorage.setItem('manual_auth_user', JSON.stringify(safeParsed));
            }
            setCurrentUser(safeParsed);
            setSession({ user: { email: safeParsed.email || null }, app_metadata: { provider: 'manual' } });
            setIsAuthorized(true);
            setIsCheckingAuth(false);
            return;
          }
        }

        const oauthBootRequest = !!localStorage.getItem('oauth_booting');
        if (oauthBootRequest) {
          localStorage.removeItem('oauth_booting');
        }

        const { data } = await supabase.auth.getSession();
        if (data?.session) {
          await handleSession(data.session, oauthBootRequest);
        } else {
          setIsAuthorized(false);
          setIsCheckingAuth(false);
        }
      } catch (error) {
        console.error('Auth initialization failed:', error);
        setIsCheckingAuth(false);
      }
    };

    initAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session) {
        handleSession(session, !!localStorage.getItem('oauth_booting'));
      }
    });

    return () => subscription?.unsubscribe();
  }, []);

  useEffect(() => {
    let logoutTimer;
    const resetTimer = () => {
      if (logoutTimer) clearTimeout(logoutTimer);

      logoutTimer = setTimeout(async () => {
        toast.error('Sesi berakhir karena tidak ada aktivitas selama 2 jam.', {
          position: 'top-center',
          className: 'border-4 border-black rounded-none font-black bg-red-500 text-white shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]'
        });
        localStorage.removeItem('manual_auth_user');
        await supabase.auth.signOut();
        setIsAuthorized(false);
        setCurrentUser(null);
        setSession(null);
        setShowOAuthBooting(false);
      }, 7200000);
    };

    if (isAuthorized) {
      window.addEventListener('mousemove', resetTimer);
      window.addEventListener('keydown', resetTimer);
      window.addEventListener('scroll', resetTimer);
      window.addEventListener('click', resetTimer);
      resetTimer();
    }

    return () => {
      window.removeEventListener('mousemove', resetTimer);
      window.removeEventListener('keydown', resetTimer);
      window.removeEventListener('scroll', resetTimer);
      window.removeEventListener('click', resetTimer);
      if (logoutTimer) clearTimeout(logoutTimer);
    };
  }, [isAuthorized]);

  const logout = async () => {
    localStorage.removeItem('manual_auth_user');
    await supabase.auth.signOut();
    setIsAuthorized(false);
    setCurrentUser(null);
    setSession(null);
    setShowOAuthBooting(false);
  };

  return {
    isAuthorized,
    isCheckingAuth,
    currentUser,
    showOAuthBooting,
    oauthBootUserName,
    logout,
    setCurrentUser,
  };
}