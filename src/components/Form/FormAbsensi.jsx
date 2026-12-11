import { useState, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import {
  X,
  Upload,
  CheckCircle2,
  FileText,
  Thermometer,
  Clock,
  Loader2,
  AlertCircle,
  Camera,
  UserCheck
} from 'lucide-react';

function sanitizeFilenamePart(value, fallback = 'unknown') {
  if (!value) return fallback;
  return String(value)
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || fallback;
}

export default function FormAbsensiModal({
  isOpen,
  onClose,
  session,
  studentId,
  student = null,
  existingRecord = null,
  onSuccess
}) {
  const [status, setStatus] = useState('Hadir');
  const [reason, setReason] = useState('');
  const [photoFile, setPhotoFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!isOpen) return;

    if (existingRecord && ['Hadir', 'Izin', 'Sakit'].includes(existingRecord.status)) {
      setStatus(existingRecord.status);
      setReason(existingRecord.reason || '');
      if (existingRecord.status === 'Hadir' && existingRecord.proof_path && /^https?:\/\//i.test(existingRecord.proof_path)) {
        setPreviewUrl(existingRecord.proof_path);
      } else {
        setPreviewUrl('');
      }
    } else {
      setStatus('Hadir');
      setReason('');
      setPreviewUrl('');
    }
    setPhotoFile(null);
    setErrorMsg('');
  }, [isOpen, existingRecord, session?.id]);

  useEffect(() => {
    return () => {
      if (previewUrl && previewUrl.startsWith('blob:')) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  if (!isOpen || !session) return null;

  const isGuest = student?.role === 'guest' || !studentId;

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setErrorMsg('File bukti kehadiran harus berupa gambar (JPG, PNG, atau WEBP).');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Ukuran foto maksimal 5 MB.');
      return;
    }

    if (previewUrl && previewUrl.startsWith('blob:')) {
      URL.revokeObjectURL(previewUrl);
    }

    setErrorMsg('');
    setPhotoFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (isGuest) {
      setErrorMsg('Akun showcase/tamu tidak dapat mengirim absensi.');
      return;
    }

    if (session.status !== 'OPEN') {
      setErrorMsg('Sesi absensi untuk mata kuliah ini sudah ditutup.');
      return;
    }

    if ((status === 'Izin' || status === 'Sakit') && !reason.trim()) {
      setErrorMsg(`Untuk status ${status}, kamu wajib menuliskan alasan lengkap.`);
      return;
    }

    const hasExistingWebProof =
      existingRecord?.status === 'Hadir' &&
      existingRecord?.proof_path &&
      /^https?:\/\//i.test(existingRecord.proof_path);

    if (status === 'Hadir' && !photoFile && !hasExistingWebProof) {
      setErrorMsg('Untuk status Hadir, kamu wajib mengunggah foto bukti kehadiran.');
      return;
    }

    setSubmitting(true);
    try {
      // Pastikan sesi masih OPEN di server sebelum menyimpan
      const { data: latestSession, error: sessCheckErr } = await supabase
        .from('attendance_sessions')
        .select('status')
        .eq('id', session.id)
        .maybeSingle();

      if (sessCheckErr || !latestSession || latestSession.status !== 'OPEN') {
        throw new Error('Sesi absensi sudah ditutup oleh sistem/admin.');
      }

      let finalProofPath = null;
      let finalReason = null;

      if (status === 'Hadir') {
        if (photoFile) {
          const ext = (photoFile.name.split('.').pop() || 'jpg').toLowerCase();
          const safeNama = sanitizeFilenamePart(student?.nama, 'mahasiswa');
          const safeNim = sanitizeFilenamePart(student?.nim, String(studentId));
          const [yyyy, mm, dd] = String(session.attendance_date).split('-');
          const tanggalStr = `${dd}-${mm}-${yyyy}`;
          const safeMatkul = sanitizeFilenamePart(session.mata_kuliah, 'matkul');

          const storagePath = `${session.id}/${safeNama}_${safeNim}_${tanggalStr}_${safeMatkul}_${Date.now()}.${ext}`;

          const { error: uploadErr } = await supabase.storage
            .from('attendance-proofs')
            .upload(storagePath, photoFile, {
              cacheControl: '3600',
              upsert: true,
              contentType: photoFile.type
            });

          if (uploadErr) {
            throw new Error(`Gagal mengunggah foto bukti: ${uploadErr.message}`);
          }

          const { data: publicData } = supabase.storage
            .from('attendance-proofs')
            .getPublicUrl(storagePath);

          finalProofPath = publicData?.publicUrl || storagePath;
        } else {
          finalProofPath = existingRecord.proof_path;
        }
        finalReason = reason.trim() || null;
      } else {
        finalReason = reason.trim();
        finalProofPath = null;
      }

      const payload = {
        status,
        reason: finalReason,
        proof_path: finalProofPath,
        updated_at: new Date().toISOString()
      };

      if (existingRecord?.id) {
        const { error: updateErr } = await supabase
          .from('attendance_records')
          .update(payload)
          .eq('id', existingRecord.id);

        if (updateErr) throw updateErr;
      } else {
        const { error: insertErr } = await supabase
          .from('attendance_records')
          .insert({
            session_id: session.id,
            student_id: studentId,
            ...payload
          });

        if (insertErr) throw insertErr;
      }

      if (onSuccess) await onSuccess();
      onClose();
    } catch (err) {
      setErrorMsg(err.message || 'Terjadi kesalahan saat menyimpan absensi.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/75 z-[60] flex items-center justify-center p-3 backdrop-blur-sm">
      <div className="bg-white border-4 border-black shadow-[10px_10px_0px_0px_rgba(0,0,0,1)] w-full max-w-md max-h-[92vh] overflow-y-auto">
        {/* HEADER */}
        <div className="bg-black text-white p-4 flex justify-between items-center border-b-4 border-black sticky top-0 z-10">
          <div>
            <span className="text-[10px] text-green-400 font-mono uppercase block">
              FORM KONFIRMASI ABSENSI
            </span>
            <h3 className="text-base font-black uppercase leading-tight">
              {session.mata_kuliah}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="bg-red-500 text-white p-1.5 border-2 border-white hover:bg-red-600 transition-all"
          >
            <X size={18} strokeWidth={3} />
          </button>
        </div>

        {/* INFO SESI */}
        <div className="bg-yellow-100 border-b-4 border-black p-3 text-xs font-bold space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 uppercase font-black">
              <UserCheck size={14} /> {session.dosen || 'Dosen Pengampu'}
            </span>
            <span className="bg-green-400 border border-black px-2 py-0.5 text-[10px] font-black uppercase">
              SESI DIBUKA
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-gray-700 font-mono text-[11px]">
            <Clock size={13} /> {session.attendance_date} • {session.jam_mulai?.slice(0, 5)} - {session.jam_selesai?.slice(0, 5)} WIB
          </div>
        </div>

        {/* FORM */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-4">
          {errorMsg && (
            <div className="bg-red-100 border-2 border-red-600 text-red-900 p-3 text-xs font-bold flex items-start gap-2 shadow-[3px_3px_0px_0px_rgba(220,38,38,1)]">
              <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* PILIHAN STATUS */}
          <div>
            <label className="block text-xs font-black uppercase mb-2">
              Pilih Status Kehadiran
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setStatus('Hadir')}
                className={`p-2.5 border-2 border-black font-black text-xs uppercase flex flex-col items-center gap-1 transition-all ${
                  status === 'Hadir'
                    ? 'bg-green-400 text-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] -translate-y-0.5'
                    : 'bg-gray-100 text-gray-700 hover:bg-green-100'
                }`}
              >
                <CheckCircle2 size={18} strokeWidth={2.5} />
                Hadir
              </button>

              <button
                type="button"
                onClick={() => setStatus('Izin')}
                className={`p-2.5 border-2 border-black font-black text-xs uppercase flex flex-col items-center gap-1 transition-all ${
                  status === 'Izin'
                    ? 'bg-yellow-300 text-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] -translate-y-0.5'
                    : 'bg-gray-100 text-gray-700 hover:bg-yellow-100'
                }`}
              >
                <FileText size={18} strokeWidth={2.5} />
                Izin
              </button>

              <button
                type="button"
                onClick={() => setStatus('Sakit')}
                className={`p-2.5 border-2 border-black font-black text-xs uppercase flex flex-col items-center gap-1 transition-all ${
                  status === 'Sakit'
                    ? 'bg-orange-300 text-black shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] -translate-y-0.5'
                    : 'bg-gray-100 text-gray-700 hover:bg-orange-100'
                }`}
              >
                <Thermometer size={18} strokeWidth={2.5} />
                Sakit
              </button>
            </div>
          </div>

          {/* INPUT FOTO BUKTI UNTUK HADIR */}
          {status === 'Hadir' && (
            <div className="space-y-2">
              <label className="block text-xs font-black uppercase">
                Foto Bukti Kehadiran <span className="text-red-600">*</span>
              </label>

              <label className="border-2 border-dashed border-black bg-gray-50 hover:bg-green-50 p-4 flex flex-col items-center justify-center gap-2 cursor-pointer transition-colors">
                <Camera size={24} className="text-black" />
                <span className="text-xs font-black uppercase text-center">
                  {photoFile ? photoFile.name : 'Klik untuk pilih / ambil foto bukti'}
                </span>
                <span className="text-[10px] font-mono text-gray-600">
                  Format JPG/PNG/WEBP (Maks. 5 MB)
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>

              {previewUrl && (
                <div className="border-2 border-black p-2 bg-gray-100">
                  <span className="block text-[10px] font-black uppercase mb-1 text-gray-700">
                    Pratinjau Bukti Foto:
                  </span>
                  <img
                    src={previewUrl}
                    alt="Pratinjau bukti absensi"
                    className="w-full max-h-48 object-cover border border-black"
                  />
                </div>
              )}
            </div>
          )}

          {/* ALASAN UNTUK IZIN / SAKIT */}
          {(status === 'Izin' || status === 'Sakit') && (
            <div>
              <label className="block text-xs font-black uppercase mb-1.5">
                {status === 'Izin' ? 'Alasan Izin' : 'Keterangan Sakit'}{' '}
                <span className="text-red-600">*</span>
              </label>
              <textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={
                  status === 'Izin'
                    ? 'Contoh: Ada keperluan keluarga mendadak'
                    : 'Contoh: Demam dan sedang beristirahat'
                }
                className="w-full border-2 border-black p-2.5 text-xs font-bold bg-white focus:outline-none focus:bg-yellow-50"
              />
            </div>
          )}

          {/* FOOTER BUTTONS */}
          <div className="flex justify-end gap-2 pt-2 border-t-2 border-black">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 border-2 border-black bg-gray-200 text-black font-black text-xs uppercase hover:bg-gray-300"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting || isGuest}
              className="px-5 py-2 border-2 border-black bg-green-400 text-black font-black text-xs uppercase hover:bg-green-300 shadow-[3px_3px_0px_0px_rgba(0,0,0,1)] active:translate-x-0.5 active:translate-y-0.5 flex items-center gap-1.5 disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 size={14} className="animate-spin" /> MENYIMPAN...
                </>
              ) : (
                <>
                  <Upload size={14} /> KIRIM ABSENSI
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}