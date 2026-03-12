import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import pdfParse from 'pdf-parse';
import mammoth from 'mammoth';
import { generateEmbedding, chunkText } from '@/lib/embeddings';
import { getDb } from '@/lib/db';
import { upsertChunk } from '@/lib/upstash-vector';

export const runtime = 'nodejs';

async function extractTextFromFile(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const result = await pdfParse(buffer);
    return result.text || '';
  }
  if (name.endsWith('.docx')) {
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const result = await mammoth.extractRawText({ buffer });
    return result.value || '';
  }
  return await file.text();
}

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File;
    const userId = formData.get('userId') as string;

    if (!file || !userId) {
      return NextResponse.json({ error: 'File and userId are required' }, { status: 400 });
    }

    const content = await extractTextFromFile(file);
    if (!content.trim()) {
      return NextResponse.json({ error: 'Could not read any text content' }, { status: 400 });
    }

    const db = getDb();
    const documentId = randomUUID();
    const title = file.name.replace(/\.[^/.]+$/, '');

    const { data: document, error: insertError } = await db
      .from('documents')
      .insert({
        id: documentId,
        user_id: userId,
        title,
        file_name: file.name,
        file_size: file.size,
        content,
        status: 'processing',
      })
      .select()
      .single();

    if (insertError) throw insertError;

    const chunks = chunkText(content);
    let successCount = 0;

    for (let i = 0; i < chunks.length; i++) {
      try {
        const chunk = chunks[i];
        const embedding = await generateEmbedding(chunk);

        await upsertChunk(`${document.id}_${i}`, embedding, {
          documentId: document.id,
          userId,
          content: chunk,
          chunkIndex: i,
          title: document.title,
          fileName: document.file_name,
        });
        successCount++;
      } catch (e) {
        console.error(`Chunk ${i} failed:`, e);
      }
    }

    const finalStatus = successCount === chunks.length ? 'completed' : successCount > 0 ? 'partially_completed' : 'failed';

    await db
      .from('documents')
      .update({ status: finalStatus, updated_at: new Date().toISOString() })
      .eq('id', document.id);

    return NextResponse.json({ document, chunksCount: successCount });
  } catch (error) {
    console.error('Final Error:', error);
    return NextResponse.json({ error: 'Failed to process document' }, { status: 500 });
  }
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const userId = searchParams.get('userId');
    if (!userId) return NextResponse.json({ error: 'userId is required' }, { status: 400 });

    const db = getDb();
    const { data: documents, error } = await db
      .from('documents')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;

    return NextResponse.json({ documents: documents || [] });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch' }, { status: 500 });
  }
}