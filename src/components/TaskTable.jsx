import { useEffect, useState, useRef } from 'react'; 
import toast from 'react-hot-toast';
import confetti from 'canvas-confetti';
import { CheckCircle2, Award, Zap } from 'lucide-react';

import { supabase } from '../lib/supabase';
import HistoryDashboard from './HistoryDashboard';
import DateRangePicker from './DateRangePicker';
import { useGuestMode, warnGuestReadOnly } from '../lib/guestMode';

const calculateTaskPoints = (createdAtIso, deadlineIso, completedAt = new Date()) => {
  const created = new Date(createdAtIso || Date.now() - 7 * 24 * 60 * 60 * 1000).getTime();
  const deadline = new Date(deadlineIso).getTime();
  const completed = new Date(completedAt).getTime();

  if (completed >= deadline) return 5;

  const totalDuration = deadline - created;
  if (totalDuration <= 0) return 100;

  const remainingTime = deadline - completed;
  const ratio = Math.max(0, Math.min(1, remainingTime / totalDuration));

  return Math.round(5 + ratio * 95);
};

export default function TaskTable({ studentId, onRefresh }) {
  const isGuest = useGuestMode();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAll, setShowAll] = useState(false);
  
  const syncLock = useRef(false);

  const [courses, setCourses] = useState([]);
  const [selectedCourse, setSelectedCourse] = useState('');
  const [dateRange, setDateRange] = useState({ start: null, end: null });

  const displayedTasks = showAll ? tasks : tasks.slice(0, 3);

  const syncExpiredTasks = async () => {
    if (isGuest) return;
    if (!studentId || syncLock.current) return; 
    syncLock.current = true;
    const now = new Date().toISOString();

    try {
      const { data: expiredTasks, error } = await supabase
        .from('student_tasks')
        .select('id, task_id, is_completed, points_earned, created_at, deadline')
        .eq('student_id', studentId)
        .lt('deadline', now);

      if (error) {
        console.error("Error checking expired tasks:", error);
        return;
      }

      if (expiredTasks && expiredTasks.length > 0) {
        console.log(`Peringatan: ${expiredTasks.length} tugas kedaluwarsa dipindahkan ke riwayat.`);
        const historyPayload = expiredTasks.map(t => ({
          student_id: studentId,
          task_id: t.task_id,
          status: t.is_completed ? 'COMPLETED' : 'OVERDUE',
          points_earned: t.is_completed ? (t.points_earned || 5) : 0,
          completed_at: now
        }));

        const { error: insertError } = await supabase
          .from('histories_task')
          .insert(historyPayload);
        
        if (!insertError) {
          const idsToDelete = expiredTasks.map(t => t.id);
          await supabase.from('student_tasks').delete().in('id', idsToDelete);
        } else {
          console.error("Gagal menyisipkan ke histories_task:", insertError);
        }
      }
    } catch (error) {
      console.error("Gagal menyinkronkan tugas basi:", error);
    } finally {
      syncLock.current = false;
    }
  };

  const fetchStudentTasks = async () => {
    if (!studentId) {
      console.warn("TaskTable: studentId belum tersedia/null!");
      setLoading(false);
      return;
    }

    setLoading(true);
    
    // Sinkronkan tugas yang lewat deadline
    await syncExpiredTasks();

    try {
      // Gunakan tasks!inner jika menyaring berdasarkan course_id
      let query = supabase
        .from('student_tasks')
        .select(`
          id, deadline, is_completed, points_earned, created_at, task_id, submission_link, 
          tasks!inner ( 
            id, judul, deskripsi, materi, created_at, course_id,
            courses ( mata_kuliah (nama_matkul), semester )
          )
        `)
        .eq('student_id', studentId);

      if (selectedCourse) {
        query = query.eq('tasks.course_id', selectedCourse);
      }

      if (dateRange.start) {
        query = query.gte('deadline', dateRange.start.toISOString());
      }
      if (dateRange.end) {
        query = query.lte('deadline', dateRange.end.toISOString());
      }

      const { data, error } = await query.order('deadline', { ascending: true });

      if (error) {
        console.error("Error Fetch Student Tasks:", error);
      } else {
        console.log("Data Tasks Terambil:", data);
        setTasks(data || []);
      }
    } catch (err) {
      console.error("Exception Fetch Tasks:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let isMounted = true;

    const loadData = async () => {
      if (isMounted) {
        const { data: coursesData } = await supabase
          .from('courses')
          .select('id, mata_kuliah (nama_matkul)');
        if (coursesData) setCourses(coursesData);

        await fetchStudentTasks();
      }
    };

    loadData();

    return () => {
      isMounted = false;
    };
  }, [studentId]);

  useEffect(() => {
    if (studentId) {
      fetchStudentTasks();
    }
  }, [selectedCourse, dateRange]);

  const handleToggleTask = async (taskItem) => {
    if (isGuest) {
      warnGuestReadOnly();
      return;
    }

    const currentStatus = taskItem.is_completed;
    const newStatus = !currentStatus;

    let calculatedPoints = 0;
    if (newStatus) {
      const taskCreatedAt = taskItem.tasks?.created_at || taskItem.created_at;
      calculatedPoints = calculateTaskPoints(taskCreatedAt, taskItem.deadline, new Date());
    }

    try {
      const { data, error } = await supabase
        .from('student_tasks')
        .update({ 
          is_completed: newStatus,
          points_earned: calculatedPoints
        })
        .eq('id', taskItem.id)
        .select();

      if (error) throw error;

      if (!data || data.length === 0) {
        toast.error("Gagal memperbarui database. Periksa RLS atau ID tugas!", {
          position: 'top-center',
          className: 'border-4 border-black font-black bg-red-500 text-white shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]'
        });
        return;
      }

      if (newStatus) {
        triggerConfetti();
        toast.success(`Selamat! Kamu mendapatkan +${calculatedPoints} POIN! 🎉`, {
          position: 'top-center',
          className: 'border-4 border-black font-black bg-yellow-400 text-black shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]'
        });
      }
      
      await fetchStudentTasks();
      if (onRefresh) onRefresh();
    } catch (error) {
      toast.error("Gagal mengupdate tugas!", {
        position: 'top-center',
        className: 'border-4 border-black rounded-none font-black bg-red-500 text-white shadow-[4px_4px_0px_0px_rgba(0,0,0,1)]'
      });
      console.error("Detail Error Update:", error);
    }
  };
  
  const MateriAction = ({ materi }) => {
    if (!materi) return null;

    const lines = materi
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);

    const [selectedIndex, setSelectedIndex] = useState(0);
    const selectedMateri = lines[selectedIndex] || '';

    const urlRegex = /^(http|https):\/\/[^ "]+$/;
    const isLink = urlRegex.test(selectedMateri);
    const isSupabaseFile = isLink && selectedMateri.includes('materi_tugas');

    return (
      <div className="relative group/materi inline-block mr-2">
        {lines.length > 1 && (
          <div className="mb-2">
            <label className="block text-[10px] uppercase font-black text-gray-700 mb-1">Pilih Link Materi</label>
            <select
              value={selectedIndex}
              onChange={(e) => setSelectedIndex(Number(e.target.value))}
              className="w-full border-2 border-black bg-white text-[10px] font-black uppercase p-2"
            >
              {lines.map((line, index) => (
                <option key={index} value={index}>
                  Link {index + 1}
                </option>
              ))}
            </select>
          </div>
        )}

        {isLink ? (
          <a
            href={selectedMateri}
            target="_blank"
            rel="noopener noreferrer"
            download={isSupabaseFile}
            className="inline-flex items-center gap-1 mt-2 bg-green-400 border-2 border-black px-2 py-1 text-[10px] font-black uppercase shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none transition-all"
          >
            {isSupabaseFile ? 'UNDUH MATERI' : 'BUKA MATERI'}
          </a>
        ) : (
          <div className="inline-flex items-center gap-1 mt-2 bg-green-400 border-2 border-black px-2 py-1 text-[10px] font-black uppercase cursor-help shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]">
            Catatan Materi
          </div>
        )}

        <div className="absolute bottom-full left-0 mb-2 hidden group-hover/materi:block z-50">
          <div className="bg-black text-white text-[9px] p-2 border-2 border-purple-400 w-48 break-words shadow-[4px_4px_0px_0px_rgba(147,51,234,1)]">
            <span className="text-purple-300 font-black block mb-1">DETAIL MATERI:</span>
            {isSupabaseFile ? 'Materi siap diunduh.' : selectedMateri}
          </div>
        </div>
      </div>
    );
  };

  const triggerConfetti = () => {
    const duration = 3 * 1000;
    const animationEnd = Date.now() + duration;
    const defaults = { startVelocity: 30, spread: 360, ticks: 60, zIndex: 0 };

    const randomInRange = (min, max) => Math.random() * (max - min) + min;

    const interval = setInterval(function() {
      const timeLeft = animationEnd - Date.now();

      if (timeLeft <= 0) {
        return clearInterval(interval);
      }

      const particleCount = 50 * (timeLeft / duration);
      
      confetti({
        ...defaults,
        particleCount,
        origin: { x: randomInRange(0.1, 0.3), y: Math.random() - 0.2 },
        colors: ['#4ade80', '#9333ea', '#ffffff', '#000000'] 
      });
      confetti({
        ...defaults,
        particleCount,
        origin: { x: randomInRange(0.7, 0.9), y: Math.random() - 0.2 },
        colors: ['#4ade80', '#9333ea', '#ffffff', '#000000']
      });
    }, 250);
  };

  const fmtDate = (iso) =>
    new Date(iso).toLocaleString('id-ID', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
    });

  return (
    <div className="px-4 sm:px-6 pb-24 mt-8">
      <HistoryDashboard studentId={studentId} />  
      <div id="task" className="scroll-reveal border-4 border-black bg-white shadow-[12px_12px_0px_0px_rgba(0,0,0,1)] relative z-10">
        <div className="bg-black text-white p-5 font-black uppercase">
          <div className="flex justify-between items-center border-b-2 border-gray-700 pb-4 mb-4">
            <span className="text-xl tracking-tight">Daftar Tugas</span>
            <button 
              onClick={fetchStudentTasks}
              className="text-xs border-2 border-green-400 px-3 py-1 text-green-400 hover:bg-green-400 hover:text-black transition-colors"
            >
              REFRESH
            </button>
          </div>

          {/* FILTER SECTION */}
          <div className="mb-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1">
                <label className="block text-[10px] text-gray-400 mb-1">Filter Mata Kuliah</label>
                <select
                  value={selectedCourse}
                  onChange={(e) => setSelectedCourse(e.target.value)}
                  className="w-full bg-white border-2 border-gray-600 text-black px-3 py-2 text-sm font-bold uppercase"
                >
                  <option value="">Semua Mata Kuliah</option>
                  {courses.map(course => (
                    <option key={course.id} value={course.id}>
                      {course.mata_kuliah?.nama_matkul}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex-1">
                <label className="block text-[10px] text-gray-400 mb-1">Filter Tanggal Deadline</label>
                <DateRangePicker
                  startDate={dateRange.start}
                  endDate={dateRange.end}
                  onStartDateChange={(date) => setDateRange(prev => ({ ...prev, start: date }))}
                  onEndDateChange={(date) => setDateRange(prev => ({ ...prev, end: date }))}
                  onClear={() => setDateRange({ start: null, end: null })}
                />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setSelectedCourse('');
                  setDateRange({ start: null, end: null });
                }}
                className="text-xs border-2 border-red-400 px-3 py-1 text-red-400 hover:bg-red-400 hover:text-white transition-colors"
              >
                RESET FILTER
              </button>
            </div>
          </div>

          <div className="text-[10px] text-yellow-400 tracking-widest leading-relaxed font-mono">
            ⚡ MAKIN CEPAT KAMU SELESAIKAN TUGAS, MAKIN BANYAK POIN YANG DIDAPATKAN (100 POIN ➔ 5 POIN)!
          </div>
        </div>

        {/* LIST TUGAS */}
        <div className="divide-y-4 divide-black">
          {loading ? (
            <div className="p-12 text-center font-black text-gray-500 uppercase italic animate-pulse">
              Memuat daftar tugas...
            </div>
          ) : tasks.length > 0 ? (
            displayedTasks.map((item) => {
              const isDone = item.is_completed;
              const link = item.submission_link;

              const currentPotentialPoints = calculateTaskPoints(
                item.tasks?.created_at || item.created_at,
                item.deadline
              );

              const renderSubmissionAction = () => {
                if (!link) return null;

                const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
                const urlRegex = /^(http|https):\/\/[^ "]+$/;

                if (emailRegex.test(link)) {
                  return (
                    <a 
                      href={`mailto:${link}`} 
                      className="inline-flex items-center gap-1 mt-2 bg-yellow-400 border-2 border-black px-2 py-1 text-[10px] font-black uppercase shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none transition-all"
                    >
                      Kirim di Sini (Email)
                    </a>
                  );
                }

                if (urlRegex.test(link)) {
                  return (
                    <a 
                      href={link} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 mt-2 bg-blue-400 text-white border-2 border-black px-2 py-1 text-[10px] font-black uppercase shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-none transition-all"
                    >
                      Kirim di Sini (Link)
                    </a>
                  );
                }

                return (
                  <div className="mt-2 flex items-start gap-1">
                    <span className="bg-gray-200 border-2 border-black px-2 py-0.5 text-[9px] font-black uppercase">Note:</span>
                    <span className="text-[10px] font-bold text-gray-700 italic">{link}</span>
                  </div>
                );
              };

              return (
                <div 
                  key={item.id} 
                  className={`group flex items-center transition-all duration-300 ease-out
                    ${isDone 
                      ? 'bg-green-50/50 hover:bg-green-50 hover:shadow-[inset_8px_0px_0px_0px_rgba(39,245,84,10)]' 
                      : 'bg-white hover:bg-purple-50 hover:shadow-[inset_8px_0px_0px_0px_rgba(147,51,234,1)]'
                    }`}
                >
                  <div className="p-4 border-r-4 border-black flex-shrink-0 relative z-10">
                    {isGuest ? (
                      <span className="w-10 h-10 border-4 border-black flex items-center justify-center bg-gray-200 text-[9px] font-black uppercase">
                        Lihat
                      </span>
                    ) : (
                      <button
                        onClick={() => handleToggleTask(item)}
                        className={`w-10 h-10 border-4 border-black flex items-center justify-center transition-all duration-300 shadow-[4px_4px_0px_0px_rgba(0,0,0,1)] active:shadow-none active:translate-x-1 active:translate-y-1
                        ${isDone 
                          ? 'bg-green-400 group-hover:bg-green-500 group-hover:-translate-y-1 group-hover:-translate-x-1 group-hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]' 
                          : 'bg-white group-hover:bg-yellow-400 group-hover:-translate-y-1 group-hover:-translate-x-1 group-hover:shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]'
                        }`}
                      >
                        <CheckCircle2 className={`w-6 h-6 text-black stroke-[3px] transition-transform duration-300 ${!isDone && 'group-hover:scale-110'}`} />
                      </button>
                    )}
                  </div>

                  <div className={`p-4 flex-1 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-transform duration-300 ${!isDone && 'group-hover:translate-x-1'}`}>
                    <div>
                      <h4 className={`font-black uppercase text-sm sm:text-base ${isDone ? 'line-through text-gray-500' : ''}`}>
                        {item.tasks?.judul}
                      </h4>
                      <p className="text-xs italic text-gray-600">
                        {item.tasks?.courses?.mata_kuliah?.nama_matkul} (Sem {item.tasks?.courses?.semester})
                      </p>
                      
                      <div className="flex flex-wrap items-center gap-2">
                        {!isDone && <MateriAction materi={item.tasks?.materi} />}
                        {!isGuest && !isDone && renderSubmissionAction()}
                      </div>

                      {item.tasks?.deskripsi && (
                        <div className="mt-3 p-2 bg-gray-50 border-l-4 border-purple-400 rounded">
                          <p className="text-[11px] font-semibold text-purple-600 uppercase mb-1">Deskripsi:</p>
                          <p className="text-xs text-gray-700 leading-relaxed">{item.tasks.deskripsi}</p>
                        </div>
                      )}
                    </div>

                    <div className="text-right flex flex-col items-end shrink-0">
                      <span className="text-[10px] font-black uppercase text-gray-400">Deadline</span>
                      <span className={`font-black text-sm ${isDone ? 'text-gray-400' : 'text-purple-600'}`}>
                        {fmtDate(item.deadline)}
                      </span>

                      {isDone ? (
                        <span className="bg-green-400 border border-black text-black text-[10px] px-2 py-0.5 mt-1 font-black uppercase italic shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] flex items-center gap-1">
                          <Award size={12} /> +{item.points_earned || 5} PTS
                        </span>
                      ) : (
                        <span className="bg-yellow-300 border border-black text-black text-[10px] px-2 py-0.5 mt-1 font-black uppercase shadow-[2px_2px_0px_0px_rgba(0,0,0,1)] flex items-center gap-1">
                          <Zap size={12} /> SISA: +{currentPotentialPoints} PTS
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="p-12 text-center font-black text-gray-400 uppercase italic">
              Tidak ada tugas aktif!
            </div>
          )}
        </div>

        {/* FOOTER */}
        <div className="bg-gray-100 p-3 border-t-4 border-black flex justify-between items-center gap-4">
          <span className="text-xs font-black uppercase">Total: {tasks.length} Tugas Menunggu</span>
          {tasks.length > 3 && (
            <button
              onClick={() => setShowAll(!showAll)}
              className="ml-auto text-xs border-2 border-purple-600 px-3 py-1.5 text-purple-600 font-black uppercase hover:bg-purple-600 hover:text-white transition-colors shadow-[2px_2px_0px_0px_rgba(147,51,234,1)]"
            >
              {showAll ? '▼ TAMPILKAN LEBIH SEDIKIT' : '▲ TAMPILKAN SEMUA'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}