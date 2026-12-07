/**
 * ============================================================================
 * AKADEMI MELOPHONY — NETLIFY SERVERLESS FUNCTION (PAKET 2)
 * Lokasi file di repo: netlify/functions/gemini.js
 *
 * FUNGSI FILE INI:
 * 1. Menjadi jembatan aman ke Google Gemini API (API Key tersimpan aman di
 *    Netlify Environment Variables, tidak pernah bocor ke browser).
 * 2. Melayani "Kakak Mentor AI" (Mode Sokratik untuk Melody, Simphony & teman).
 * 3. Melayani "Studio Kurikulum AI" di Panel Guru (otomatis menyusun modul
 *    Deep Learning + Mini-Game + Eksperimen dalam format JSON siap simpan).
 * 4. Opsional: Mengirim notifikasi instan ke Bot Telegram Keluarga jika
 *    TELEGRAM_BOT_TOKEN dan TELEGRAM_CHAT_ID diisi di Netlify.
 * ============================================================================
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json; charset=utf-8'
};

/**
 * Helper memanggil Gemini REST API dengan fallback model otomatis
 * agar tetap stabil jika Google memperbarui nama model default.
 */
async function callGeminiAPI(apiKey, payload) {
  const preferredModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
  const candidateModels = [
    ...new Set([
      preferredModel,
      'gemini-3.5-flash-lite',
      'gemini-3.8-flash',
      'gemini-3.1-flash-lite',
      'gemini-3-flash-preview'
    ])
  ];

  let lastError = 'Gagal terhubung ke layanan Gemini AI.';

  for (const model of candidateModels) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        return await response.json();
      }

      const errBody = await response.json().catch(() => ({}));
      const errMsg = errBody?.error?.message || `HTTP ${response.status}`;
      lastError = `${model}: ${errMsg}`;

      // Jika model tidak ditemukan / sudah dihentikan (404 / 400), coba kandidat model berikutnya
      const isModelUnavailable =
        response.status === 404 ||
        (response.status === 400 && /not found|deprecated|retired|unsupported/i.test(errMsg));

      if (isModelUnavailable) {
        continue;
      }
      // Untuk error kuota/API Key lain, langsung lempar agar ditangani rapi
      throw new Error(lastError);
    } catch (err) {
      lastError = err.message || lastError;
      if (!/404|not found|deprecated|retired/i.test(String(lastError))) {
        throw new Error(lastError);
      }
    }
  }

  throw new Error(lastError);
}

/**
 * Helper opsional: kirim pesan ke Bot Telegram Keluarga (100% gratis)
 * Tidak akan mengganggu jalannya aplikasi bila belum diatur.
 */
async function sendTelegramNotification(messageText) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId || !messageText) return false;

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: `🎼 Akademi Melophony\n${messageText}`
      })
    });
    return res.ok;
  } catch (err) {
    console.error('Telegram notification error:', err.message);
    return false;
  }
}

/**
 * Handler utama Netlify Function (CommonJS — jalan tanpa perlu package.json)
 */
exports.handler = async (event) => {
  // Tangani CORS Preflight
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Metode tidak diizinkan. Gunakan POST.' })
    };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch (err) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Format JSON tidak valid.' })
    };
  }

  const { mode, telegramMsg } = body;

  // MODE 0: Kirim Notifikasi Telegram saja (opsional saat anak selesai misi/tukar koin)
  if (mode === 'notify') {
    const sent = await sendTelegramNotification(telegramMsg);
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: true, telegramSent: sent })
    };
  }

  // Cek ketersediaan GEMINI_API_KEY di Netlify Environment Variables
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: 'GEMINI_API_KEY belum dipasang di Netlify Environment Variables.'
      })
    };
  }

  try {
    // ========================================================================
    // MODE 1: KAKAK MENTOR AI (SOKRATIK — TIDAK MEMBOCORKAN JAWABAN!)
    // ========================================================================
    if (mode === 'mentor') {
      const { student = {}, question = '', contextText = '', history = [] } = body;
      if (!question.trim()) {
        return {
          statusCode: 400,
          headers: CORS_HEADERS,
          body: JSON.stringify({ error: 'Pertanyaan tidak boleh kosong.' })
        };
      }

      const studentName = student.name || 'Peserta';
      const studentGrade = student.grade || 'SMP';
      const studentSchool = student.school || 'Akademi Melophony';
      const studentLevel = student.unlocked_level || 1;

      const systemPrompt = `Kamu adalah "Kakak Mentor AI" di aplikasi game edukasi Akademi Melophony.
Saat ini kamu sedang mendampingi ${studentName} (${studentGrade}, ${studentSchool}, sedang di Level ${studentLevel}).

ATURAN WAJIB (SANGAT PENTING):
1. DILARANG langsung memberikan kunci jawaban mentah jika peserta sedang menanyakan soal latihan atau ujian bos!
2. Gunakan metode Sokratik & empiris (ala Cambridge/IB): jelaskan konsepnya dengan analogi sehari-hari yang dekat dengan usia ${studentGrade}, pecah masalah jadi langkah kecil, lalu akhiri dengan 1 pertanyaan pemancing agar peserta menemukan jawabannya sendiri.
3. Gunakan Bahasa Indonesia yang hangat, ramah, singkat (maksimal 2-3 paragraf pendek atau poin rapi), dan menyemangati.
4. Jika peserta bertanya tentang rasa ingin tahu sains, sejarah, logika, atau dunia (bukan meminta kunci soal), jelaskan dengan tajam secara kritis dan empiris, lalu ajak berpikir lebih jauh.
${contextText ? `\nKONTEKS MISI YANG SEDANG DIBUKA PESERTA:\n${contextText}` : ''}`;

      // Susun riwayat 6 pesan terakhir agar Kakak AI nyambung dengan obrolan sebelumnya
      const contents = [];
      if (Array.isArray(history)) {
        history.slice(-6).forEach((item) => {
          if (item && item.message) {
            contents.push({
              role: item.sender === 'user' ? 'user' : 'model',
              parts: [{ text: String(item.message) }]
            });
          }
        });
      }
      contents.push({ role: 'user', parts: [{ text: question.trim() }] });

      const data = await callGeminiAPI(apiKey, {
        contents,
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: {
          temperature: 0.7,
          maxOutputTokens: 650
        }
      });

      const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!reply) {
        throw new Error('Gemini AI mengembalikan jawaban kosong.');
      }

      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ ok: true, reply })
      };
    }

    // ========================================================================
    // MODE 2: STUDIO KURIKULUM AI DI PANEL GURU (OUTPUT JSON TERSTRUKTUR)
    // ========================================================================
    if (mode === 'generate_module') {
      const { levelNum = 1, worldName = 'Pulau Pemula', schoolEq = 'SD', subjectName = 'IPA', topic = '' } = body;
      if (!topic.trim()) {
        return {
          statusCode: 400,
          headers: CORS_HEADERS,
          body: JSON.stringify({ error: 'Topik modul tidak boleh kosong.' })
        };
      }

      const systemPrompt = `Kamu adalah perancang kurikulum game edukasi Akademi Melophony yang memadukan Kurikulum Nasional Indonesia (Permendikdasmen 2025 dengan pendekatan Deep Learning & KKA) serta metode sekolah internasional (Cambridge Empirical Inquiry & IB Critical Thinking).
Semua teks harus berbahasa Indonesia yang jelas, menarik, dan sesuai usia jenjangnya (sisipkan 1-2 istilah Inggris penting dalam kurung jika relevan).`;

      const userPrompt = `Buatkan 1 modul belajar interaktif lengkap untuk:
- Level Game: Level ${levelNum} — ${worldName} (${schoolEq})
- Mata Pelajaran: ${subjectName}
- Topik / Kisi-Kisi: ${topic.trim()}

Wajib menyertakan:
1. Judul menarik & ringkasan 1-2 kalimat.
2. Bacaan inti Deep Learning: 1 analogi dunia nyata, 3 poin konsep kunci, dan 1 pertanyaan pemantik berpikir kritis.
3. 1 Mini-Game Sortir Keranjang (2 keranjang + 3 kartu item dengan index keranjang 0 atau 1 + petunjuk Sokratik).
4. 1 Mini-Game Cocokkan Kartu (3 pasangan left & right yang unik).
5. 1 soal Pilihan Ganda penalaran (4 pilihan, correctIndex 0-3, petunjuk tanpa membocorkan jawaban, dan penjelasan).
6. 1 soal Essay Kritis beserta petunjuk berpikir.
7. 1 Eksperimen / Praktik Rumah sederhana (alat sederhana, 3 langkah, dan pertanyaan pengamatan).`;

      const data = await callGeminiAPI(apiKey, {
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: {
          temperature: 0.7,
          responseMimeType: 'application/json',
          responseSchema: {
            type: 'OBJECT',
            properties: {
              title: { type: 'STRING' },
              summary: { type: 'STRING' },
              analogy: { type: 'STRING' },
              points: { type: 'ARRAY', items: { type: 'STRING' } },
              promptQuestion: { type: 'STRING' },
              sortGame: {
                type: 'OBJECT',
                properties: {
                  prompt: { type: 'STRING' },
                  baskets: { type: 'ARRAY', items: { type: 'STRING' } },
                  cards: {
                    type: 'ARRAY',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        text: { type: 'STRING' },
                        basket: { type: 'INTEGER' },
                        hint: { type: 'STRING' }
                      }
                    }
                  }
                }
              },
              matchGame: {
                type: 'OBJECT',
                properties: {
                  prompt: { type: 'STRING' },
                  pairs: {
                    type: 'ARRAY',
                    items: {
                      type: 'OBJECT',
                      properties: {
                        left: { type: 'STRING' },
                        right: { type: 'STRING' }
                      }
                    }
                  }
                }
              },
              mcq: {
                type: 'OBJECT',
                properties: {
                  prompt: { type: 'STRING' },
                  options: { type: 'ARRAY', items: { type: 'STRING' } },
                  correctIndex: { type: 'INTEGER' },
                  hint: { type: 'STRING' },
                  explanation: { type: 'STRING' }
                }
              },
              shortQuestion: {
                type: 'OBJECT',
                properties: {
                  prompt: { type: 'STRING' },
                  hint: { type: 'STRING' }
                }
              },
              experiment: {
                type: 'OBJECT',
                properties: {
                  prompt: { type: 'STRING' },
                  materials: { type: 'ARRAY', items: { type: 'STRING' } },
                  steps: { type: 'ARRAY', items: { type: 'STRING' } },
                  observationPrompt: { type: 'STRING' }
                }
              }
            }
          }
        }
      });

      const rawJson = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawJson) {
        throw new Error('Gagal menerima JSON modul dari Gemini AI.');
      }

      const parsedModule = JSON.parse(rawJson);

      if (telegramMsg) {
        await sendTelegramNotification(telegramMsg);
      }

      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({ ok: true, module: parsedModule })
      };
    }

    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: `Mode "${mode}" tidak dikenali.` })
    };
  } catch (err) {
    console.error('Gemini Function Error:', err);
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: err.message || 'Terjadi kendala saat menghubungi Gemini AI.'
      })
    };
  }
};
