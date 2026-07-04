import { GoogleGenAI } from "@google/genai";
import { NextRequest, NextResponse } from "next/server";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export async function POST(req: NextRequest) {
  try {
    const { imageBase64 } = await req.json();

    if (!imageBase64) {
      return NextResponse.json({ error: 'No image provided' }, { status: 400 });
    }

    // Strip the data:image/png;base64, prefix if present
    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');

    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: [
        {
          role: 'user',
          parts: [
            { text: "You are a sophisticated OCR system. Extract all text and formatting from this image as Markdown, preserving the structural layout, headings, bold text, lists, and tables as accurately as possible. Output ONLY the raw markdown content. Do not include introductory text." },
            {
              inlineData: {
                data: base64Data,
                mimeType: "image/png"
              }
            }
          ]
        }
      ]
    });

    return NextResponse.json({ text: response.text || '' });

  } catch (error: any) {
    console.error('OCR Error:', error);
    return NextResponse.json({ error: error.message || 'Failed to extract text' }, { status: 500 });
  }
}
