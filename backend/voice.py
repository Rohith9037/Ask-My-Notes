# voice.py - the live voice door: browser <-> our backend <-> Gemini Live
import asyncio
import json
from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from google.genai import types
from live_config import CONFIG, MODEL, answer_tool_call, get_gemini

router = APIRouter()


@router.websocket("/voice")
async def voice(ws: WebSocket):
    await ws.accept()
    try:
        gemini = get_gemini()
    except RuntimeError as e:
        await ws.send_text(json.dumps({"type": "error", "text": str(e)}))
        await ws.close(code=1011)
        return

    try:
        async with gemini.aio.live.connect(model=MODEL, config=CONFIG) as session:
            await ws.send_text(json.dumps({"type": "ready"}))

            async def browser_to_gemini():
                try:
                    while True:
                        msg = await ws.receive()
                        if msg.get("type") == "websocket.disconnect":
                            break
                        raw_bytes = msg.get("bytes")
                        if raw_bytes:
                            await session.send_realtime_input(
                                audio=types.Blob(data=raw_bytes, mime_type="audio/pcm;rate=16000")
                            )
                            continue
                        raw_text = msg.get("text")
                        if raw_text:
                            payload = json.loads(raw_text)
                            msg_type = payload.get("type")
                            if msg_type == "audio_stream_end":
                                await session.send_realtime_input(audio_stream_end=True)
                            elif msg_type == "history":
                                items = payload.get("messages") or []
                                turns = [
                                    {
                                        "role": "model" if m.get("role") == "bot" else "user",
                                        "parts": [{"text": str(m.get("text", ""))}],
                                    }
                                    for m in items[-12:]
                                    if m.get("text")
                                ]
                                if turns:
                                    await session.send_client_content(
                                        turns=turns,
                                        turn_complete=False,
                                    )
                except WebSocketDisconnect:
                    pass

            async def gemini_to_browser():
                while True:
                    async for response in session.receive():
                        if response.tool_call:
                            await ws.send_text(json.dumps({"type": "thinking"}))
                            await answer_tool_call(session, response.tool_call)
                        content = response.server_content
                        if not content:
                            continue
                        if content.interrupted:
                            await ws.send_text(json.dumps({"type": "interrupted"}))
                        if content.model_turn:
                            for part in content.model_turn.parts:
                                if part.inline_data:          # 24 kHz voice
                                    await ws.send_bytes(part.inline_data.data)
                        in_text = content.input_transcription and content.input_transcription.text
                        if in_text:
                            await ws.send_text(json.dumps({"type": "user_caption", "text": in_text}))
                        out_text = content.output_transcription and content.output_transcription.text
                        if out_text:
                            await ws.send_text(json.dumps({"type": "caption", "text": out_text}))
                        if content.turn_complete:
                            await ws.send_text(json.dumps({"type": "done"}))

            # Run both directions at once; stop both when the browser leaves
            tasks = [
                asyncio.create_task(browser_to_gemini()),
                asyncio.create_task(gemini_to_browser()),
            ]
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)
    except WebSocketDisconnect:
        pass
    except Exception as e:
        try:
            await ws.send_text(json.dumps({"type": "error", "text": str(e)}))
            await ws.close(code=1011)
        except Exception:
            pass
