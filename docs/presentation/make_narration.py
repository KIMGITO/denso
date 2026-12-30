import os
from gtts import gTTS
from pptx import Presentation

HERE = os.path.dirname(os.path.abspath(__file__))
PPTX_PATH = os.path.join(HERE, "Denso-walkthrough.pptx")
OUT_DIR = os.path.join(HERE, "narration")
os.makedirs(OUT_DIR, exist_ok=True)

prs = Presentation(PPTX_PATH)
for i, slide in enumerate(prs.slides, start=1):
    text = ""
    if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
        text = slide.notes_slide.notes_text_frame.text.strip()
    if text:
        out_file = os.path.join(OUT_DIR, f"slide_{i:02d}.mp3")
        gTTS(text=text, lang="en").save(out_file)
        print("Saved", out_file)