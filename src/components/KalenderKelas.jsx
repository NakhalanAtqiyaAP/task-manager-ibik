import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import {
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Clock,
  BookOpen,
  CheckCircle2,
  X,
  MapPin,
  UserCheck,
  RefreshCw,
  AlertCircle,
  AlertTriangle,
  ClipboardCheck,
  Users,
  ExternalLink
} from 'lucide-react';
import {
  getStudentStartYear,
  getStudentCurrentSemester,
  getSemesterLabel
} from '../utilts/semesterHelper';
import FormAbsensiModal from './FormAbsensiModal';

const daysOfWeek = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const monthNames = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

export default function KalenderKelas({ studentId, student = null }) {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [schedules, setSchedules] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [attendanceSessions, setAttendanceSessions] = useState([]);
  const [attendanceRecordsBySession, setAttendanceRecordsBySession] = useState({});
  const [loading, setLoading] = useState(false);
  const [selectedDayNum, setSelectedDayNum] = useState(null);
  const [activeAttendanceForm, setActiveAttendanceForm] = useState(null);

  const year = currentDate.getFullYear();
  const month = currentDate.getMonth();
  const startYear = getStudentStartYear(student);
  const isBeforeEnrollment = year < startYear || (year === startYear && month + 1 < 8);
  const viewedSemester = getStudentCurrentSemester(student, currentDate);
  const semesterDisplayLabel = isBeforeEnrollment
    ? 'Pra-Perkuliahan'
    : getSemesterLabel(student, currentDate);

  useEffect(() => {
    fetchCalendarData();
  }, [
    studentId,
    student?.start_year,
    student?.tahun_masuk,
    student?.angkatan,
    student?.kelas,
    student?.class_name,
    year,
    month
  ]);

  const fetchCalendarData = async () => {
    setLoading(true);
    try {
      // 1. Fetch Jadwal Kuliah sesuai semester dari bulan yang sedang dilihat
      if (isBeforeEnrollment) {
        setSchedules([]);
      } else {
        const { data: scheduleData, error: schedErr } = await supabase
          .from('jadwal_kuliah')
          .select('*')
          .eq('semester', viewedSemester)
          .order('jam_mulai', { ascending: true });

        if (schedErr) {
          console.error('Error fetching schedules:', schedErr);
          setSchedules([]);
        } else {
          setSchedules(scheduleData || []);
        }
      }

      // 2. Fetch Sesi Absensi & Record Mahasiswa untuk bulan yang sedang dilihat
      const monthStr = String(month + 1).padStart(2, '0');
      const lastDayNumber = new Date(year, month + 1, 0).getDate();
      const monthStartStr = `${year}-${monthStr}-01`;
      const monthEndStr = `${year}-${monthStr}-${String(lastDayNumber).padStart(2, '0')}`;

      const { data: sessionData, error: sessErr } = await supabase
        .from('attendance_sessions')
        .select('*')
        .gte('attendance_date', monthStartStr)
        .lte('attendance_date', monthEndStr)
        .order('jam_mulai', { ascending: true });

      if (sessErr) {
        console.error('Error fetching attendance sessions:', sessErr);
        setAttendanceSessions([]);
        setAttendanceRecordsBySession({});
      } else {
        const sessionsList = sessionData || [];
        setAttendanceSessions(sessionsList);

        if (sessionsList.length > 0) {
          const sessionIds = sessionsList.map((s) => s.id);
          const { data: recordData, error: recErr } = await supabase
            .from('attendance_records')
            .select(`
              id, session_id, student_id, status, reason, proof_path, updated_at,
              students!inner ( id, nama, nim, role, status )
            `)
            .in('session_id', sessionIds);

          if (recErr) {
            console.error('Error fetching attendance records:', recErr);
            setAttendanceRecordsBySession({});
          } else {
            const groupedRecords = {};
            (recordData || []).forEach((rec) => {
              if (!groupedRecords[rec.session_id]) {
                groupedRecords[rec.session_id] = [];
              }
              groupedRecords[rec.session_id].push(rec);
            });

            Object.keys(groupedRecords).forEach((sessId) => {
              groupedRecords[sessId].sort((a, b) => {
                const nimA = String(a.students?.nim || '');
                const nimB = String(b.students?.nim || '');
                if (nimA !== nimB) return nimA.localeCompare(nimB);
                return String(a.students?.nama || '').localeCompare(String(b.students?.nama || ''));
              });
            });

            setAttendanceRecordsBySession(groupedRecords);
          }
        } else {
          setAttendanceRecordsBySession({});
        }
      }

      // 3. Fetch Tugas Mahasiswa (Aktif & Terlewat)
      if (studentId) {
        const nowIso = new Date().toISOString();

        const { data: activeTaskData, error: taskErr } = await supabase
          .from('student_tasks')
          .select(`
            id, deadline, is_completed,
            tasks (
              id, judul, deskripsi, materi,
              courses ( mata_kuliah ( nama_matkul ) )
            )
          `)
          .eq('student_id', studentId);

        if (taskErr) console.error('Error fetching active tasks:', taskErr);

        const { data: historyTaskData, error: histErr } = await supabase
          .from('histories_task')
          .select(`
            id, status, completed_at,
            tasks (
              id, judul, deskripsi, materi,
              courses ( mata_kuliah ( nama_matkul ) )
            )
          `)
          .eq('student_id', studentId);

        if (histErr) console.error('Error fetching history tasks:', histErr);

        const formattedActiveTasks = (activeTaskData || []).map((t) => {
          const isOverdue = !t.is_completed && new Date(t.deadline) < new Date();
          return {
            id: `active-${t.id}`,
            deadline: t.deadline,
            is_completed: t.is_completed,
            is_overdue: isOverdue,
            status: t.is_completed ? 'COMPLETED' : isOverdue ? 'OVERDUE' : 'PENDING',
            judul: t.tasks?.judul || 'Tugas',
            deskripsi: t.tasks?.deskripsi || '',
            materi: t.tasks?.materi || '',
            nama_matkul: t.tasks?.courses?.mata_kuliah?.nama_matkul || 'Umum'
          };
        });

        const formattedHistoryTasks = (historyTaskData || []).map((h) => {
          const isOverdue = h.status === 'OVERDUE';
          return {
            id: `hist-${h.id}`,
            deadline: h.completed_at || nowIso,
            is_completed: h.status === 'COMPLETED',
            is_overdue: isOverdue,
            status: h.status,
            judul: h.tasks?.judul || 'Tugas',
            deskripsi: h.tasks?.deskripsi || '',
            materi: h.tasks?.materi || '',
            nama_matkul: h.tasks?.courses?.mata_kuliah?.nama_matkul || 'Umum'
          };
        });

        setTasks([...formattedActiveTasks, ...formattedHistoryTasks]);
      }
    } catch (err) {
      console.error('Failed to load calendar data:', err);
    } finally {
      setLoading(false);
    }
  };

  const firstDayOfMonth = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const prevMonth = () => {
    setSelectedDayNum(null);
    setCurrentDate(new Date(year, month - 1, 1));
  };

  const nextMonth = () => {
    setSelectedDayNum(null);
    setCurrentDate(new Date(year, month + 1, 1));
  };

  const goToToday = () => {
    setSelectedDayNum(null);
    setCurrentDate(new Date());
  };

  const getAttendanceBadgeMeta = (status, sessionStatus = 'CLOSED') => {
    switch (status) {
      case 'Hadir':
        return {
          label: 'HADIR',
          shortLabel: '✓ HADIR',
          className: 'bg-green-400 text-black'
        };
      case 'Izin':
        return {
          label: 'IZIN',
          shortLabel: '📝 IZIN',
          className: 'bg-yellow-300 text-black'
        };
      case 'Sakit':
        return {
          label: 'SAKIT',
          shortLabel: '🤒 SAKIT',
          className: 'bg-orange-300 text-black'
        };
      default:
        if (sessionStatus === 'OPEN') {
          return {
            label: 'BELUM ABSEN',
            shortLabel: '● ABSEN DIBUKA',
            className: 'bg-cyan-300 text-black animate-pulse'
          };
        }
        return {
          label: 'TIDAK ADA KABAR',
          shortLabel: '✕ ALPA',
          className: 'bg-red-500 text-white'
        };
    }
  };

  const getSessionSummary = (sessionId) => {
    const records = attendanceRecordsBySession[sessionId] || [];
    const counts = {
      Hadir: 0,
      Izin: 0,
      Sakit: 0,
      'Tidak Ada Kabar': 0
    };

    records.forEach((rec) => {
      const st = rec.status || 'Tidak Ada Kabar';
      if (counts[st] !== undefined) counts[st]++;
    });

    const myRecord = studentId
      ? records.find((r) => String(r.student_id) === String(studentId)) || null
      : null;

    return { records, counts, myRecord, total: records.length };
  };

  const getItemsForDate = (dayNumber) => {
    const targetDate = new Date(year, month, dayNumber);
    const dayName = daysOfWeek[targetDate.getDay()];
    const dateString = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNumber).padStart(2, '0')}`;

    const daySchedules = schedules.filter((s) => {
      if (s.tipe_jadwal === 'UTS' || s.tipe_jadwal === 'UAS') {
        return s.tanggal_ujian === dateString;
      }
      return s.hari?.toLowerCase() === dayName.toLowerCase();
    });

    const daySessions = attendanceSessions.filter(
      (sess) => sess.attendance_date === dateString
    );

    const dayTasks = tasks.filter((t) => {
      if (!t.deadline) return false;
      const taskDate = new Date(t.deadline);
      return (
        taskDate.getDate() === dayNumber &&
        taskDate.getMonth() === month &&
        taskDate.getFullYear() === year
      );
    });

    return { daySchedules, daySessions, dayTasks, targetDate, dayName, dateString };
  };

  const selectedDay = selectedDayNum
    ? { dayNum: selectedDayNum, ...getItemsForDate(selectedDayNum) }
    : null;

  const getStatusBadgeClass = (status) => {
    switch (status) {
      case 'Online': return 'bg-blue-400 text-black';
      case 'Offline': return 'bg-green-400 text-black';
      case 'Dibatalkan': return 'bg-red-500 text-white';
      default: return 'bg-gray-300 text-black';
    }
  };

  const getMovementBadgeClass = (status) => (
    status === 'Pindah Jadwal' ? 'bg-orange-300 text-black' : 'bg-yellow-300 text-black'
  );

  const renderSessionAttendanceSection = (session, matchedSchedule = null) => {
    const { records, counts, myRecord } = getSessionSummary(session.id);
    const isSessionOpen = session.status === 'OPEN';
    const isGuest = !studentId || student?.role === 'guest';
    const myBadge = getAttendanceBadgeMeta(myRecord?.status || 'Tidak Ada Kabar', session.status);

    return (
      <div className="mt-2 pt-2 border-t-2 border-dashed border-black space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`px-2 py-0.5 text-[9px] font-black border border-black uppercase ${
              isSessionOpen ? 'bg-cyan-300 text-black' : 'bg-gray-200 text-black'
            }`}>
              ABSENSI: {isSessionOpen ? 'DIBUKA' : 'DITUTUP'}
            </span>

            {!isGuest && (
              <span className={`px-2 py-0.5 text-[9px] font-black border border-black uppercase ${myBadge.className}`}>
                STATUS KAMU: {myBadge.label}
              </span>
            )}
          </div>

          {isSessionOpen && !isGuest && (
            <button
              type="button"
              onClick={() => setActiveAttendanceForm({ session, existingRecord: myRecord })}
              className="bg-green-400 hover:bg-green-300 text-black border-2 border-black px-2.5 py-1 text-[10px] font-black uppercase shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 flex items-center gap-1"
            >
              <ClipboardCheck size={12} strokeWidth={3} />
              {myRecord && ['Hadir', 'Izin', 'Sakit'].includes(myRecord.status)
                ? 'UBAH ABSENSI'
                : 'ISI ABSENSI'}
            </button>
          )}
        </div>

        {/* REKAP BADGE JUMLAH KEHADIRAN MAHASISWA */}
        <div className="flex flex-wrap gap-1.5 text-[9px] font-black uppercase">
          <span className="bg-green-200 border border-black px-1.5 py-0.5">
            Hadir: {counts.Hadir}
          </span>
          <span className="bg-yellow-200 border border-black px-1.5 py-0.5">
            Izin: {counts.Izin}
          </span>
          <span className="bg-orange-200 border border-black px-1.5 py-0.5">
            Sakit: {counts.Sakit}
          </span>
          <span className="bg-red-200 border border-black px-1.5 py-0.5">
            Tidak Ada Kabar: {counts['Tidak Ada Kabar']}
          </span>
        </div>

        {/* DAFTAR BADGE ABSENSI PARA MAHASISWA */}
        {records.length > 0 && (
          <div className="bg-gray-50 border-2 border-black p-2">
            <div className="flex items-center gap-1 text-[10px] font-black uppercase mb-1.5 text-gray-800">
              <Users size={12} /> Daftar Kehadiran Mahasiswa ({records.length})
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {records.map((rec) => {
                const badge = getAttendanceBadgeMeta(rec.status, session.status);
                const isMe = studentId && String(rec.student_id) === String(studentId);
                const hasWebProof = rec.status === 'Hadir' && rec.proof_path && /^https?:\/\//i.test(rec.proof_path);

                return (
                  <div
                    key={rec.id}
                    className={`flex flex-wrap items-center justify-between gap-1.5 p-1.5 border border-black text-[10px] ${
                      isMe ? 'bg-green-50 ring-1 ring-black' : 'bg-white'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="font-black uppercase block truncate">
                        {rec.students?.nama || '-'} {isMe ? '(KAMU)' : ''}
                      </span>
                      <span className="text-[9px] font-mono text-gray-600 block">
                        {rec.students?.nim || '-'}
                        {(rec.status === 'Izin' || rec.status === 'Sakit') && rec.reason
                          ? ` • ${rec.reason}`
                          : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {hasWebProof && (
                        <a
                          href={rec.proof_path}
                          target="_blank"
                          rel="noreferrer"
                          title="Lihat foto bukti kehadiran"
                          className="bg-blue-200 hover:bg-blue-300 border border-black px-1.5 py-0.5 text-[9px] font-black uppercase flex items-center gap-0.5"
                        >
                          FOTO <ExternalLink size={9} />
                        </a>
                      )}
                      <span className={`px-1.5 py-0.5 text-[9px] font-black border border-black uppercase ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {matchedSchedule === null && (
          <p className="text-[10px] font-mono text-gray-600">
            ⏰ {session.jam_mulai?.slice(0, 5)} - {session.jam_selesai?.slice(0, 5)} WIB • 👨‍🏫 {session.dosen || '—'}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="px-3 sm:px-6 pb-24 mt-8">
      <div id="kalender" className="scroll-reveal border-3 sm:border-4 border-black bg-white shadow-[6px_6px_0px_0px_rgba(0,0,0,1)] md:shadow-[10px_10px_0px_0px_rgba(0,0,0,1)] relative z-10">

        {/* HEADER KALENDER */}
        <div className="bg-black text-white p-4 md:p-6 font-black uppercase">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b-2 border-gray-800 pb-4 mb-4 gap-4">
            <span className="text-xl md:text-2xl tracking-tight flex items-center gap-2.5">
              <CalendarIcon size={28} strokeWidth={2.5} className="shrink-0 text-green-400" />
              KALENDER AKADEMIK & TUGAS
            </span>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                onClick={fetchCalendarData}
                disabled={loading}
                className="text-xs font-black border-2 border-green-400 px-3 py-2 text-green-400 hover:bg-green-400 hover:text-black transition-all shadow-[2px_2px_0px_0px_rgba(74,222,128,0.5)] active:translate-x-0.5 active:translate-y-0.5 flex items-center gap-1.5"
              >
                <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
                {loading ? 'SYNC...' : 'REFRESH'}
              </button>

              <button
                onClick={goToToday}
                className="text-xs font-black bg-green-400 text-black border-2 border-black px-3 py-2 hover:bg-green-300 transition-all shadow-[2px_2px_0px_0px_rgba(255,255,255,0.8)] active:translate-x-0.5 active:translate-y-0.5"
              >
                HARI INI
              </button>
            </div>
          </div>

          {/* NAVIGASI BULAN */}
          <div className="flex items-center justify-between bg-gray-900 border-2 border-gray-700 p-2 sm:p-3">
            <button
              onClick={prevMonth}
              className="bg-green-400 text-black border-2 border-black p-1.5 hover:bg-green-300 transition-all shadow-[2px_2px_0px_0px_rgba(255,255,255,1)] active:translate-x-0.5 active:translate-y-0.5"
            >
              <ChevronLeft size={20} strokeWidth={3} />
            </button>

            <span className="text-base sm:text-lg font-black tracking-widest text-green-400">
              {monthNames[month]} {year}
            </span>

            <button
              onClick={nextMonth}
              className="bg-green-400 text-black border-2 border-black p-1.5 hover:bg-green-300 transition-all shadow-[2px_2px_0px_0px_rgba(255,255,255,1)] active:translate-x-0.5 active:translate-y-0.5"
            >
              <ChevronRight size={20} strokeWidth={3} />
            </button>
          </div>
        </div>

        {/* KETERANGAN LEGENDA (LEGEND) */}
        <div className="bg-green-200 border-b-4 border-black p-3 text-xs font-black uppercase flex flex-wrap gap-4 items-center justify-between">
          <div className="flex flex-wrap gap-3 items-center">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-blue-400 border border-black inline-block"></span>
              Jadwal Kelas
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-cyan-300 border border-black inline-block"></span>
              Absen Dibuka
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-green-400 border border-black inline-block"></span>
              Hadir / Selesai
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-yellow-300 border border-black inline-block"></span>
              Izin / Sakit
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-purple-400 border border-black inline-block"></span>
              Tugas Aktif
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 bg-red-500 border border-black inline-block"></span>
              Alpa / Terlewat
            </span>
          </div>
          <span className="text-[10px] text-gray-700 font-mono">KLIK TANGGAL UNTUK RINCIAN & ABSENSI</span>
        </div>

        {/* INFO SEMESTER TANPA DATA JADWAL */}
        {!loading && schedules.length === 0 && (
          <div className="bg-yellow-100 border-b-4 border-black px-4 py-2 text-[11px] font-black uppercase text-black text-center">
            Belum ada data jadwal mata kuliah untuk {semesterDisplayLabel}.
          </div>
        )}

        {/* HEADER HARI GRID */}
        <div className="grid grid-cols-7 bg-black text-white text-center font-black text-[10px] sm:text-xs uppercase border-b-4 border-black">
          {daysOfWeek.map((d, i) => (
            <div key={d} className={`p-2 border-r border-gray-800 ${i === 0 ? 'text-red-400' : ''}`}>
              {d.slice(0, 3)}
            </div>
          ))}
        </div>

        {/* GRID KALENDER */}
        <div className="grid grid-cols-7 bg-gray-200 gap-px border-b-4 border-black">
          {Array.from({ length: firstDayOfMonth }).map((_, idx) => (
            <div key={`empty-${idx}`} className="bg-gray-100 min-h-[85px] sm:min-h-[120px] p-1 opacity-40"></div>
          ))}

          {Array.from({ length: daysInMonth }).map((_, idx) => {
            const dayNum = idx + 1;
            const { daySchedules, daySessions, dayTasks } = getItemsForDate(dayNum);

            const isToday =
              new Date().getDate() === dayNum &&
              new Date().getMonth() === month &&
              new Date().getFullYear() === year;

            const hasOpenAttendance = daySessions.some((s) => s.status === 'OPEN');
            const totalItems = daySchedules.length + dayTasks.length;

            return (
              <div
                key={`day-${dayNum}`}
                onClick={() => setSelectedDayNum(dayNum)}
                className={`bg-white min-h-[85px] sm:min-h-[120px] p-1 sm:p-2 cursor-pointer transition-all hover:bg-green-50 flex flex-col justify-between border border-gray-300 relative group ${
                  isToday ? 'bg-green-100 ring-2 ring-black ring-inset' : ''
                }`}
              >
                <div className="flex justify-between items-center mb-1 gap-1">
                  <span className={`text-xs sm:text-sm font-black px-1.5 py-0.5 ${
                    isToday
                      ? 'bg-black text-green-400 shadow-[1px_1px_0px_0px_rgba(0,0,0,1)]'
                      : 'text-black'
                  }`}>
                    {dayNum}
                  </span>
                  <div className="flex items-center gap-1">
                    {hasOpenAttendance && (
                      <span className="text-[7px] sm:text-[8px] font-black bg-cyan-300 text-black border border-black px-1 uppercase animate-pulse">
                        ABSEN
                      </span>
                    )}
                    {isToday && (
                      <span className="hidden sm:inline-block text-[8px] font-black bg-green-400 text-black border border-black px-1 uppercase">
                        HARI INI
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-1 flex-1 overflow-hidden">
                  {daySchedules.slice(0, 2).map((s) => {
                    const matchedSession = daySessions.find(
                      (sess) => String(sess.schedule_id) === String(s.id)
                    );
                    const summary = matchedSession ? getSessionSummary(matchedSession.id) : null;
                    const myBadge = matchedSession
                      ? getAttendanceBadgeMeta(summary?.myRecord?.status || 'Tidak Ada Kabar', matchedSession.status)
                      : null;

                    return (
                      <div key={`sched-${s.id}`} className="space-y-0.5">
                        <div className="bg-blue-300 border border-black px-1 py-0.5 text-[8px] sm:text-[10px] font-black uppercase truncate shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] flex items-center justify-between">
                          <span className="truncate">{s.mata_kuliah}</span>
                          <span className="hidden sm:inline text-[7px] bg-white px-0.5 border border-black shrink-0 ml-1">
                            {s.jam_mulai?.slice(0, 5)}
                          </span>
                        </div>

                        {/* BADGE ABSENSI MAHASISWA & REKAP KELAS DI KALENDER */}
                        {matchedSession && summary && (
                          <div className="flex items-center justify-between gap-0.5">
                            {myBadge && (
                              <span className={`border border-black px-1 py-0 text-[7px] sm:text-[8px] font-black uppercase truncate ${myBadge.className}`}>
                                {myBadge.shortLabel}
                              </span>
                            )}
                            <span className="hidden sm:inline-block bg-gray-100 border border-black px-1 text-[7px] font-black text-black shrink-0">
                              {summary.counts.Hadir}/{summary.total} H
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Tampilkan badge sesi tambahan jika ada sesi tanpa match schedule_id */}
                  {daySchedules.length === 0 && daySessions.slice(0, 1).map((sess) => {
                    const summary = getSessionSummary(sess.id);
                    const myBadge = getAttendanceBadgeMeta(summary?.myRecord?.status || 'Tidak Ada Kabar', sess.status);
                    return (
                      <div key={`orphan-sess-${sess.id}`} className="flex items-center justify-between gap-0.5">
                        <span className={`border border-black px-1 py-0 text-[7px] sm:text-[8px] font-black uppercase truncate ${myBadge.className}`}>
                          {myBadge.shortLabel}
                        </span>
                        <span className="hidden sm:inline-block bg-gray-100 border border-black px-1 text-[7px] font-black shrink-0">
                          {summary.counts.Hadir}/{summary.total} H
                        </span>
                      </div>
                    );
                  })}

                  {dayTasks.slice(0, 2).map((t) => {
                    let taskBadgeClass = 'bg-purple-300 text-black';

                    if (t.is_completed) {
                      taskBadgeClass = 'bg-green-300 line-through text-gray-700';
                    } else if (t.is_overdue) {
                      taskBadgeClass = 'bg-red-500 text-white font-black';
                    }

                    return (
                      <div
                        key={`task-${t.id}`}
                        className={`border border-black px-1 py-0.5 text-[8px] sm:text-[10px] uppercase truncate shadow-[1px_1px_0px_0px_rgba(0,0,0,1)] flex items-center justify-between ${taskBadgeClass}`}
                      >
                        <span className="truncate">{t.judul}</span>
                      </div>
                    );
                  })}

                  {totalItems > 4 && (
                    <div className="text-[8px] sm:text-[9px] font-black text-gray-600 uppercase text-center bg-gray-200 border border-black py-0.5">
                      +{totalItems - 4} LAINNYA
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* FOOTER */}
        <div className="bg-black text-white p-3 border-t-4 border-black flex justify-between items-center text-xs font-black uppercase">
          <span>BULAN: {monthNames[month]} {year}</span>
          <span className="text-green-400">{semesterDisplayLabel}</span>
        </div>

      </div>

      {/* MODAL POPUP RINCIAN TANGGAL */}
      {selectedDay && (
        <div className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-3 backdrop-blur-sm">
          <div className="bg-white border-4 border-black shadow-[10px_10px_0px_0px_rgba(0,0,0,1)] w-full max-w-lg max-h-[90vh] overflow-y-auto">

            {/* MODAL HEADER */}
            <div className="bg-black text-white p-4 flex justify-between items-center border-b-4 border-black sticky top-0 z-10">
              <div>
                <span className="text-xs text-green-400 font-mono uppercase block">
                  AGENDA TANGGAL • {semesterDisplayLabel}
                </span>
                <h3 className="text-base sm:text-lg font-black uppercase">
                  {selectedDay.dayNum} {monthNames[month]} {year} ({daysOfWeek[selectedDay.targetDate.getDay()]})
                </h3>
              </div>
              <button
                onClick={() => setSelectedDayNum(null)}
                className="bg-red-500 text-white p-1.5 border-2 border-white hover:bg-red-600 transition-all active:translate-x-0.5 active:translate-y-0.5"
              >
                <X size={20} strokeWidth={3} />
              </button>
            </div>

            {/* MODAL BODY */}
            <div className="p-4 sm:p-6 space-y-6">

              {/* SECTION JADWAL KULIAH & ABSENSI */}
              <div>
                <div className="flex items-center gap-2 border-b-2 border-black pb-2 mb-3 bg-blue-100 p-2">
                  <BookOpen size={18} strokeWidth={3} className="text-black" />
                  <h4 className="font-black text-sm uppercase">
                    Jadwal Perkuliahan & Absensi ({selectedDay.daySchedules.length})
                  </h4>
                </div>

                {selectedDay.daySchedules.length > 0 ? (
                  <div className="space-y-3">
                    {selectedDay.daySchedules.map((s) => {
                      const matchedSession = selectedDay.daySessions.find(
                        (sess) => String(sess.schedule_id) === String(s.id)
                      );

                      return (
                        <div
                          key={s.id}
                          className="border-2 border-black p-3 bg-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] space-y-1.5"
                        >
                          <div className="flex justify-between items-start gap-2">
                            <h5 className="font-black text-sm uppercase">{s.mata_kuliah}</h5>
                            <div className="flex flex-wrap justify-end gap-1">
                              <span className={`px-2 py-0.5 text-[9px] font-black border border-black uppercase ${getStatusBadgeClass(s.status)}`}>
                                {s.status || 'OFFLINE'}
                              </span>
                              {s.status_pindah === 'Pindah Jam' && (
                                <span className={`px-2 py-0.5 text-[9px] font-black border border-black uppercase ${getMovementBadgeClass(s.status_pindah)}`}>
                                  PINDAH JAM DARI{s.jam_mulai_asal && s.jam_selesai_asal
                                    ? ` (${s.jam_mulai_asal.slice(0, 5)}-${s.jam_selesai_asal.slice(0, 5)})`
                                    : ''}
                                </span>
                              )}
                              {s.status_pindah === 'Pindah Jadwal' && (
                                <span className={`px-2 py-0.5 text-[9px] font-black border border-black uppercase ${getMovementBadgeClass(s.status_pindah)}`}>
                                  PINDAH JADWAL DARI{s.hari_asal ? ` (${s.hari_asal})` : ''}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-gray-700">
                            <span className="flex items-center gap-1">
                              <Clock size={13} /> {s.jam_mulai?.slice(0, 5)} - {s.jam_selesai?.slice(0, 5)} WIB
                            </span>
                            <span className="flex items-center gap-1">
                              <MapPin size={13} /> {s.ruangan || '—'}
                            </span>
                            <span className="flex items-center gap-1">
                              <UserCheck size={13} /> {s.dosen || '—'}
                            </span>
                          </div>

                          {matchedSession ? (
                            renderSessionAttendanceSection(matchedSession, s)
                          ) : (
                            <div className="mt-2 pt-2 border-t border-dashed border-gray-300 text-[10px] font-mono text-gray-500">
                              Belum ada sesi absensi tercatat untuk jadwal pada tanggal ini.
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs font-black text-gray-500 uppercase italic bg-gray-50 p-3 border border-dashed border-gray-400 text-center">
                    {schedules.length === 0
                      ? `Belum ada data jadwal mata kuliah untuk ${semesterDisplayLabel}.`
                      : 'Tidak ada jadwal kuliah rutin di hari ini.'}
                  </p>
                )}

                {/* SESI ABSENSI TAMBAHAN JIKA SCHEDULE ID BERBEDA/TERGESER */}
                {selectedDay.daySessions
                  .filter((sess) => !selectedDay.daySchedules.some((s) => String(s.id) === String(sess.schedule_id)))
                  .map((orphanSess) => (
                    <div
                      key={`orphan-${orphanSess.id}`}
                      className="mt-3 border-2 border-black p-3 bg-white shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]"
                    >
                      <h5 className="font-black text-sm uppercase">{orphanSess.mata_kuliah}</h5>
                      {renderSessionAttendanceSection(orphanSess, null)}
                    </div>
                  ))}
              </div>

              {/* SECTION TUGAS */}
              <div>
                <div className="flex items-center gap-2 border-b-2 border-black pb-2 mb-3 bg-purple-100 p-2">
                  <AlertCircle size={18} strokeWidth={3} className="text-black" />
                  <h4 className="font-black text-sm uppercase">
                    Deadline Tugas ({selectedDay.dayTasks.length})
                  </h4>
                </div>

                {selectedDay.dayTasks.length > 0 ? (
                  <div className="space-y-2">
                    {selectedDay.dayTasks.map((t) => {
                      let cardBg = 'bg-white';
                      if (t.is_completed) cardBg = 'bg-green-50';
                      else if (t.is_overdue) cardBg = 'bg-red-50 border-red-500';

                      return (
                        <div
                          key={t.id}
                          className={`border-2 border-black p-3 shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] space-y-1.5 ${cardBg}`}
                        >
                          <div className="flex justify-between items-start gap-2">
                            <div>
                              <h5 className={`font-black text-sm uppercase ${t.is_completed ? 'line-through text-gray-500' : ''}`}>
                                {t.judul}
                              </h5>
                              <p className="text-[10px] font-bold text-gray-600 italic">
                                {t.nama_matkul}
                              </p>
                            </div>

                            {t.is_completed ? (
                              <span className="bg-green-400 text-black border border-black px-2 py-0.5 text-[9px] font-black uppercase flex items-center gap-1">
                                <CheckCircle2 size={12} /> Selesai
                              </span>
                            ) : t.is_overdue ? (
                              <span className="bg-red-500 text-white border border-black px-2 py-0.5 text-[9px] font-black uppercase flex items-center gap-1 shadow-[1px_1px_0px_0px_rgba(0,0,0,1)]">
                                <AlertTriangle size={12} /> Terlewat
                              </span>
                            ) : (
                              <span className="bg-purple-400 text-black border border-black px-2 py-0.5 text-[9px] font-black uppercase">
                                Pending
                              </span>
                            )}
                          </div>

                          {t.deskripsi && (
                            <p className="text-xs text-gray-700 bg-gray-100 p-2 border-l-3 border-purple-500 font-mono">
                              {t.deskripsi}
                            </p>
                          )}

                          <div className="text-right text-[10px] font-mono font-bold text-gray-600">
                            Jam Deadline: {new Date(t.deadline).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs font-black text-gray-500 uppercase italic bg-gray-50 p-3 border border-dashed border-gray-400 text-center">
                    Bebas tugas! Tidak ada deadline pada tanggal ini.
                  </p>
                )}
              </div>

            </div>

            {/* MODAL FOOTER */}
            <div className="bg-gray-100 p-3 border-t-4 border-black text-right">
              <button
                onClick={() => setSelectedDayNum(null)}
                className="bg-black text-white border-2 border-black px-5 py-2 font-black uppercase text-xs hover:bg-gray-800 transition-all shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5"
              >
                TUTUP
              </button>
            </div>

          </div>
        </div>
      )}

      {/* MODAL FORM ABSENSI MAHASISWA */}
      <FormAbsensiModal
        isOpen={Boolean(activeAttendanceForm)}
        onClose={() => setActiveAttendanceForm(null)}
        session={activeAttendanceForm?.session || null}
        studentId={studentId}
        student={student}
        existingRecord={activeAttendanceForm?.existingRecord || null}
        onSuccess={fetchCalendarData}
      />
    </div>
  );
}