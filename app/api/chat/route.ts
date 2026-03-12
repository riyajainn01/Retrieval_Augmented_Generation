export const dynamic = 'force-dynamic';

import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { generateEmbedding } from '@/lib/embeddings';
import { getDb } from '@/lib/db';
import { queryChunks } from '@/lib/upstash-vector';

export const runtime = 'nodejs';

interface ChunkMetadata {
  content?: string;
  text?: string;
  documentId?: string;
  fileName?: string;
  title?: string;
  chunkIndex?: number;
}

export async function POST(request: Request) {
  try {
    const { message, conversationId, userId, scope, documentId } = await request.json();

    if (!message || !userId) {
      return NextResponse.json(
        { error: 'Message and userId are required' },
        { status: 400 }
      );
    }

    const db = getDb();
    let activeConversationId: string | null = conversationId || null;

    if (!activeConversationId) {
      const newConversationId = randomUUID();
      const title = message.substring(0, 50) + '...';

      const { error: convError } = await db
        .from('conversations')
        .insert({ id: newConversationId, user_id: userId, title });

      if (convError) throw convError;
      activeConversationId = newConversationId;
    }

    const userMessageId = randomUUID();
    const { error: userMsgError } = await db
      .from('messages')
      .insert({
        id: userMessageId,
        conversation_id: activeConversationId,
        role: 'user',
        content: message,
      });

    if (userMsgError) throw userMsgError;

    const queryEmbedding = await generateEmbedding(message);

    const similarChunks = await queryChunks(queryEmbedding, {
      topK: 5,
      userId,
      documentId: scope === 'specific' && documentId ? documentId : undefined,
    });

    let context = '';
    if (similarChunks.length > 0) {
      context = similarChunks
        .map((chunk) => {
          const metadata = chunk.metadata as ChunkMetadata;
          return metadata?.content || metadata?.text || '';
        })
        .filter((text) => text.trim().length > 0)
        .join('\n\n---\n\n');
    }

    let assistantMessage: string;
    let sources: any[] = [];

    if (!context || context.length < 5) {
      assistantMessage =
        "I couldn't find any relevant content in your uploaded documents.";
      sources = [];
    } else {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error('GEMINI_API_KEY is not set');
      }

      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });

      const systemInstruction =
        'You are a retrieval-augmented assistant. Answer ONLY using the information in the provided context.';

      const prompt = `${systemInstruction}\n\nContext:\n${context}\n\nQuestion:\n${message}`;

      const result = await model.generateContent(prompt);
      const response = await result.response;
      assistantMessage = response.text();

      sources = similarChunks.map((chunk) => {
        const metadata = chunk.metadata as ChunkMetadata;
        return {
          documentId: metadata.documentId,
          fileName: String(metadata.fileName || ''),
          title: String(metadata.title || ''),
          chunkIndex: Number(metadata.chunkIndex ?? 0),
        };
      });
    }

    const assistantMessageId = randomUUID();
    const { error: asstMsgError } = await db
      .from('messages')
      .insert({
        id: assistantMessageId,
        conversation_id: activeConversationId,
        role: 'assistant',
        content: assistantMessage,
        sources: sources,
      });

    if (asstMsgError) throw asstMsgError;

    await db
      .from('conversations')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', activeConversationId);

    return NextResponse.json({
      message: assistantMessage,
      conversationId: activeConversationId,
      sources,
    });
  } catch (error) {
    console.error('Error in chat route:', error);
    return NextResponse.json(
      { error: 'Failed to process chat message' },
      { status: 500 }
    );
  }
}