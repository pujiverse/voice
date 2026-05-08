import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Middleware to parse JSON and large requests for batching
  app.use(express.json({ limit: '50mb' }));

  // Helper to split text into chunks roughly up to limit (Google TTS limit is 5000 chars)
  // Let's use 4500 to be safe. We split by sentence boundaries to avoid cutting off words.
  function splitText(text: string, maxLen: number = 4500): string[] {
    const chunks: string[] = [];
    let currentChunk = '';
    
    // Split by newlines and periods to find safe boundaries
    const sentences = text.match(/[^.!?]+[.!?]*|\s+/g) || [text];
    
    for (const sentence of sentences) {
      if ((currentChunk.length + sentence.length) > maxLen) {
        if (currentChunk.trim().length > 0) {
          chunks.push(currentChunk);
        }
        currentChunk = sentence;
      } else {
        currentChunk += sentence;
      }
    }
    if (currentChunk.trim().length > 0) {
      chunks.push(currentChunk);
    }
    
    return chunks;
  }

  // Concatenates WAV linear16 buffers
  function concatWavs(buffers: Buffer[]): Buffer {
    if (buffers.length === 0) return Buffer.alloc(0);
    if (buffers.length === 1) return buffers[0];

    const header = buffers[0].subarray(0, 44);
    let dataLength = 0;
    for (const buf of buffers) {
      // First 44 bytes are header
      dataLength += (buf.length - 44);
    }

    const newHeader = Buffer.from(header);
    newHeader.writeUInt32LE(dataLength + 36, 4); // ChunkSize
    newHeader.writeUInt32LE(dataLength, 40);    // Subchunk2Size

    const bodyBuffers = buffers.map(buf => buf.subarray(44));
    return Buffer.concat([newHeader, ...bodyBuffers]);
  }

  app.get('/api/voices', async (req, res) => {
    try {
      const apiKey = process.env.GOOGLE_TTS_API_KEY;
      if (!apiKey || apiKey === 'MY_GOOGLE_TTS_API_KEY') {
        return res.status(400).json({ error: 'Missing or invalid GOOGLE_TTS_API_KEY. Please configure your actual API key in the settings.' });
      }

      const response = await fetch(`https://texttospeech.googleapis.com/v1/voices?key=${apiKey}`);
      if (!response.ok) {
        const errInfo = await response.text();
        let errMsg = errInfo;
        try {
          const parsed = JSON.parse(errInfo);
          if (parsed.error && parsed.error.message) {
            errMsg = parsed.error.message;
          }
        } catch (e) {}
        throw new Error(`Google TTS API Error: ${errMsg}`);
      }
      
      const data = await response.json();
      res.json(data.voices);
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ error: err.message });
    }
  });

  app.post('/api/synthesize', async (req, res) => {
    try {
      const { text, voice, languageCode, pitch, speed, format } = req.body;
      const apiKey = process.env.GOOGLE_TTS_API_KEY;

      if (!apiKey || apiKey === 'MY_GOOGLE_TTS_API_KEY') {
        return res.status(400).json({ error: 'Missing or invalid GOOGLE_TTS_API_KEY. Please configure your actual API key in the settings.' });
      }

      const chunks = splitText(text, 4500);
      const audioBuffers: Buffer[] = [];

      const encoding = format.toUpperCase() === 'WAV' ? 'LINEAR16' : 'MP3';

      for (const chunk of chunks) {
        const payload = {
          input: { text: chunk },
          voice: {
            languageCode: languageCode || 'en-US',
            name: voice || 'en-US-Journey-D',
          },
          audioConfig: {
            audioEncoding: encoding,
            pitch: pitch || 0,
            speakingRate: speed || 1,
          }
        };

        const response = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${apiKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

        if (!response.ok) {
          const errInfo = await response.text();
          let errMsg = errInfo;
          try {
            const parsed = JSON.parse(errInfo);
            if (parsed.error && parsed.error.message) {
              errMsg = parsed.error.message;
            }
          } catch (e) {}
          throw new Error(`Google TTS Synthesize Error: ${errMsg}`);
        }

        const data: any = await response.json();
        const buf = Buffer.from(data.audioContent, 'base64');
        audioBuffers.push(buf);
      }

      let finalBuffer: Buffer;
      if (encoding === 'LINEAR16' && audioBuffers.length > 1) {
        finalBuffer = concatWavs(audioBuffers);
      } else {
        finalBuffer = Buffer.concat(audioBuffers);
      }

      const mimeType = encoding === 'LINEAR16' ? 'audio/wav' : 'audio/mp3';
      res.setHeader('Content-Type', mimeType);
      res.setHeader('Content-Disposition', `attachment; filename="synthesis.${format.toLowerCase()}"`);
      res.send(finalBuffer);

    } catch (err: any) {
      console.error(err);
      res.status(500).json({ error: err.message });
    }
  });

  // Vite integration
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
