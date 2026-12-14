import { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import {
  UserPlus,
  Edit2,
  Trash2,
  Phone,
  Mail,
  UserCheck,
  RefreshCw,
  Bot,
  User
} from 'lucide-react';
import { useGuestMode, warnGuestReadOnly } from '../lib/guestMode';

export default function ManajemenDosen({ userRole, onLecturersUpdated }) {
  const isGuest = useGuestMode();
  const [lecturers, setLecturers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const [formData, setFormData] = useState({
    nama: '',
    phone_num: '',
    email: '',
    gender: '',
    usia: '',
    bot_feature_type: 'none',
    role: 'dosen',
    status: 'aktif'
  });

  useEffect(() => {
    if (userRole === 'admin') {
      fetchLecturers();
    }
  }, [userRole]);

  async function fetchLecturers() {
    setLoading(true);
    const { data, error } = await supabase
      .from('lecturers')
      .select('id, nama, phone_num, email, role, status, gender, usia, bot_feature_type')
      .order('nama', { ascending: true });

    if (error) console.error('Error fetching lecturers:', error);
    setLecturers(data || []);
    setLoading(false);
  }

  const normalizePhoneForDb = (rawPhone) => {
    let digits = rawPhone.replace(/[^0-9]/g, '');
    if (digits.startsWith('0')) {
      digits = `62${digits.substring(1)}`;
    }
    return digits;
  };

  const getSalutationPreview = (gender, usia) => {
    const g = String(gender || '').trim().toLowerCase();
    const hasAge = usia !== '' && usia !== null && usia !== undefined;
    const age = hasAge ? Number(usia) : null;

    const isMale = g === 'laki-laki' || g === 'l';
    const isFemale = g === 'perempuan' || g === 'p';

    if (age !== null && !isNaN(age) && age < 30) {
      if (isMale) return 'Akang';
      if (isFemale) return 'Teteh';
      return 'Akang/Teteh';
    }

    if (isMale) return 'Bapak';
    if (isFemale) return 'Ibu';
    return 'Bapak/Ibu';
  };

  const getBotFeatureMeta = (type) => {
    if (type === 'full') {
      return {
        label: 'Full Chat Bot Features',
        badgeClass: 'bg-green-300 text-black'
      };
    }
    if (type === 'thanks_only') {
      return {
        label: 'Chat Bot Feature Thanks Only',
        badgeClass: 'bg-yellow-300 text-black'
      };
    }
    return {
      label: 'No Chat Bot Features',
      badgeClass: 'bg-gray-200 text-gray-800'
    };
  };

  async function handleSubmit(e) {
    e.preventDefault();
    if (isGuest) {
      warnGuestReadOnly();
      return;
    }

    const parsedUsia =
      formData.usia === '' || formData.usia === null || formData.usia === undefined
        ? null
        : parseInt(formData.usia, 10);

    if (parsedUsia !== null && (isNaN(parsedUsia) || parsedUsia < 20 || parsedUsia > 100)) {
      alert('Usia dosen harus berada di antara 20 hingga 100 tahun, atau kosongkan jika belum diketahui.');
      return;
    }

    const payload = {
      nama: formData.nama.trim(),
      phone_num: normalizePhoneForDb(formData.phone_num),
      email: formData.email.trim().toLowerCase(),
      gender: formData.gender || null,
      usia: parsedUsia,
      bot_feature_type: formData.bot_feature_type || 'none',
      role: 'dosen',
      status: formData.status
    };

    if (isEditing) {
      const { error } = await supabase
        .from('lecturers')
        .update(payload)
        .eq('id', formData.id);
      if (error) {
        alert(`Gagal memperbarui data dosen: ${error.message}`);
        return;
      }
    } else {
      const { error } = await supabase
        .from('lecturers')
        .insert([payload]);
      if (error) {
        alert(`Gagal menambahkan dosen: ${error.message}`);
        return;
      }
    }

    resetForm();
    await fetchLecturers();
    onLecturersUpdated?.();
  }

  const handleEdit = (lec) => {
    setFormData({
      id: lec.id,
      nama: lec.nama || '',
      phone_num: lec.phone_num || '',
      email: lec.email || '',
      gender: lec.gender || '',
      usia: lec.usia ?? '',
      bot_feature_type: lec.bot_feature_type || 'none',
      role: lec.role || 'dosen',
      status: lec.status || 'aktif'
    });
    setIsEditing(true);
  };

  const resetForm = () => {
    setFormData({
      nama: '',
      phone_num: '',
      email: '',
      gender: '',
      usia: '',
      bot_feature_type: 'none',
      role: 'dosen',
      status: 'aktif'
    });
    setIsEditing(false);
  };

  const inputStyles =
    'w-full bg-white border-2 border-black text-black px-3 py-2 text-xs sm:text-sm font-black focus:outline-none focus:bg-green-50 shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]';

  if (userRole !== 'admin') return null;

  return (
    <div className="px-3 sm:px-6 pb-24 mt-6">
      <div className="border-4 border-black bg-white shadow-[6px_6px_0px_0px_rgba(0,0,0,1)]">
        <div className="bg-black text-white p-4 md:p-6 font-black uppercase flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <span className="text-xl md:text-2xl tracking-tight flex items-center gap-2.5">
            <UserCheck size={26} strokeWidth={2.5} className="text-yellow-400" />
            List Dosen
          </span>
          <button
            onClick={fetchLecturers}
            disabled={loading}
            className="text-xs font-black border-2 border-white px-4 py-2 hover:bg-white hover:text-black transition-all flex items-center gap-2"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            REFRESH
          </button>
        </div>

        <form onSubmit={handleSubmit} className="bg-gray-100 border-b-4 border-black p-4 md:p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-black uppercase mb-1">Nama Dosen:</label>
              <input
                type="text"
                placeholder="Contoh: Budi Santoso, M.Kom"
                className={inputStyles}
                value={formData.nama}
                onChange={(e) => setFormData({ ...formData, nama: e.target.value })}
                required
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase mb-1">Nomor WhatsApp:</label>
              <input
                type="tel"
                placeholder="Contoh: 081234567890"
                className={inputStyles}
                value={formData.phone_num}
                onChange={(e) => setFormData({ ...formData, phone_num: e.target.value })}
                required
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase mb-1">Email Dosen:</label>
              <input
                type="email"
                placeholder="dosen@kampus.ac.id"
                className={inputStyles}
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-black uppercase mb-1">Jenis Kelamin (Gender):</label>
              <select
                className={inputStyles}
                value={formData.gender}
                onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
              >
                <option value="">-- Pilih Gender (Opsional) --</option>
                <option value="Laki-laki">Laki-laki</option>
                <option value="Perempuan">Perempuan</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase mb-1">
                Usia (Sapaan Bot: {getSalutationPreview(formData.gender, formData.usia)}):
              </label>
              <input
                type="number"
                min="20"
                max="100"
                placeholder="Contoh: 25 atau 45 (Opsional)"
                className={inputStyles}
                value={formData.usia}
                onChange={(e) => setFormData({ ...formData, usia: e.target.value })}
              />
            </div>

            <div>
              <label className="block text-[10px] font-black uppercase mb-1">Tipe Fitur Bot WhatsApp:</label>
              <select
                className={inputStyles}
                value={formData.bot_feature_type}
                onChange={(e) => setFormData({ ...formData, bot_feature_type: e.target.value })}
              >
                <option value="none">No Chat Bot Features</option>
                <option value="thanks_only">Chat Bot Feature Thanks Only</option>
                <option value="full">Full Chat Bot Features</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2 justify-end">
            <button
              type="submit"
              className="bg-green-500 hover:bg-green-600 border-2 border-black text-black px-6 py-2.5 font-black uppercase text-xs shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] flex items-center justify-center gap-2"
            >
              {isEditing ? <Edit2 size={15} strokeWidth={3} /> : <UserPlus size={15} strokeWidth={3} />}
              {isEditing ? 'UPDATE DATA DOSEN' : 'TAMBAH DOSEN'}
            </button>
            {isEditing && (
              <button
                type="button"
                onClick={resetForm}
                className="bg-gray-600 hover:bg-gray-700 border-2 border-black text-white px-6 py-2.5 font-black uppercase text-xs shadow-[3px_3px_0px_0px_rgba(0,0,0,1)]"
              >
                BATAL
              </button>
            )}
          </div>
        </form>

        <div className="divide-y-2 divide-black">
          {lecturers.length > 0 ? (
            lecturers.map((lec) => {
              const salutation = getSalutationPreview(lec.gender, lec.usia);
              const featureMeta = getBotFeatureMeta(lec.bot_feature_type);

              return (
                <div
                  key={lec.id}
                  className="p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-yellow-50"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="bg-blue-200 border border-black px-2 py-0.5 text-[10px] font-black uppercase">
                        {lec.role?.toUpperCase() || 'DOSEN'}
                      </span>
                      <span className="bg-purple-200 border border-black px-2 py-0.5 text-[10px] font-black uppercase">
                        SAPAAN: {salutation}
                      </span>
                      <span
                        className={`${featureMeta.badgeClass} border border-black px-2 py-0.5 text-[10px] font-black uppercase flex items-center gap-1`}
                      >
                        <Bot size={12} strokeWidth={2.5} />
                        {featureMeta.label}
                      </span>
                    </div>

                    <h4 className="font-black text-base uppercase text-black">{lec.nama}</h4>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-bold text-gray-700">
                      <span className="flex items-center gap-1">
                        <Phone size={14} className="text-black" /> {lec.phone_num}
                      </span>
                      <span className="flex items-center gap-1">
                        <Mail size={14} className="text-black" /> {lec.email}
                      </span>
                      {(lec.gender || lec.usia) && (
                        <span className="flex items-center gap-1 text-black">
                          <User size={14} className="text-black" />
                          {[lec.gender, lec.usia ? `${lec.usia} Thn` : null].filter(Boolean).join(' • ')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex gap-1.5 shrink-0">
                    <button
                      onClick={() => handleEdit(lec)}
                      className="bg-blue-400 hover:bg-blue-500 p-2 border-2 border-black shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]"
                      title="Edit Dosen"
                    >
                      <Edit2 size={15} className="text-black" strokeWidth={2.5} />
                    </button>
                    <button
                      onClick={async () => {
                        if (isGuest) {
                          warnGuestReadOnly();
                          return;
                        }
                        if (confirm(`Hapus data dosen ${lec.nama}?`)) {
                          const { error } = await supabase.from('lecturers').delete().eq('id', lec.id);
                          if (!error) {
                            await fetchLecturers();
                            onLecturersUpdated?.();
                          }
                        }
                      }}
                      className="bg-red-500 hover:bg-red-600 p-2 border-2 border-black shadow-[2px_2px_0px_0px_rgba(0,0,0,1)]"
                      title="Hapus Dosen"
                    >
                      <Trash2 size={15} className="text-white" strokeWidth={2.5} />
                    </button>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="p-10 text-center font-black text-gray-500 uppercase italic">
              BELUM ADA DATA DOSEN TERDAFTAR
            </div>
          )}
        </div>
      </div>
    </div>
  );
}