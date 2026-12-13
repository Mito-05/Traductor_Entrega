import os
import random
import time
from typing import Literal
from dotenv import load_dotenv
from google import genai
from google.genai import types
from google.genai.errors import APIError
from pydantic import BaseModel

load_dotenv()
client = genai.Client(api_key=os.getenv("GEMINI_API_KEY"))

class TicketResponse(BaseModel):
    categoria: Literal["incidencia_envio", "devolucion", "consulta_producto", "otro"]
    prioridad: Literal["alta", "media", "baja"]
    respuesta_sugerida: str

def procesar_ticket(mensaje: str) -> str:
    for intento in range(4):
        try:
            response = client.models.generate_content(
                model="gemini-3.1-flash-lite",
                contents=f"Analiza este mensaje y redacta una respuesta cordial en español:\n{mensaje}",
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=TicketResponse,
                ),
            )
            return response.text

        except APIError as e:
            if e.code in (429, 500, 502, 503, 504) and intento < 3:
                espera = (2 ** intento) + random.uniform(0, 1)
                print(f"Error {e.code}. Reintentando en {espera:.2f}s...")
                time.sleep(espera)
            else:
                raise


if __name__ == "__main__":
    consulta = "Hello, my order #123 hasn't arrived yet and I need it urgently!"
    print(procesar_ticket(consulta))