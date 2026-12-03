import json
import os
import random
import time
from enum import Enum
from dotenv import load_dotenv
from google import genai
from google.genai import types
from google.genai.errors import APIError
from pydantic import BaseModel, Field

# 1. Carga obligatoria de la clave API desde el archivo .env
load_dotenv()
API_KEY = os.getenv("GEMINI_API_KEY")

if not API_KEY:
    raise ValueError(
        "ERROR: No se encontró GEMINI_API_KEY. Asegúrate de crear el archivo .env "
        "basándote en .env.example."
    )

client = genai.Client(api_key=API_KEY)



class CategoriaTicket(str, Enum):
    INCIDENCIA_ENVIO = "incidencia_envio"
    DEVOLUCION = "devolucion"
    CONSULTA_PRODUCTO = "consulta_producto"
    OTRO = "otro"


class PrioridadTicket(str, Enum):
    ALTA = "alta"
    MEDIA = "media"
    BAJA = "baja"


class RespuestaSoporte(BaseModel):
    categoria: CategoriaTicket = Field(
        description="Categoría exacta de la consulta del cliente."
    )
    prioridad: PrioridadTicket = Field(
        description="Nivel de urgencia: alta (envíos perdidos/urgentes), media (devoluciones/dudas compra), baja (consultas generales)."
    )
    respuesta_sugerida: str = Field(
        description="Borrador de respuesta oficial, empática y cordial redactada siempre en español."
    )



def analizar_ticket_con_reintentos(
    mensaje_cliente: str,
    max_reintentos: int = 4,
    retardo_base: float = 1.0,
) -> dict:
    """
    Analiza un ticket de cliente usando gemini-3.1-flash-lite y devuelve un diccionario
    validado según el esquema JSON. Reintenta ante errores 429 o 5xx usando
    retroceso exponencial con jitter.
    """
    prompt = (
        "Eres un agente especialista de atención al cliente de una empresa de comercio internacional. "
        "Analiza el siguiente mensaje de un cliente (puede estar en español o inglés), clasifícalo "
        "según su categoría y prioridad, y redacta un borrador de respuesta cordial en español.\n\n"
        f"Mensaje del cliente:\n\"\"\"{mensaje_cliente}\"\"\""
    )

    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=RespuestaSoporte,
        temperature=0.2,
    )

    for intento in range(max_reintentos + 1):
        try:
            response = client.models.generate_content(
                model="gemini-3.1-flash-lite-preview",
                contents=prompt,
                config=config,
            )
            # Parseamos y validamos la respuesta estructurada
            resultado_validado = RespuestaSoporte.model_validate_json(response.text)
            return resultado_validado.model_dump()

        except APIError as e:
            # Captura de errores temporales: 429 (Too Many Requests) o 500/502/503/504 (Errores de servidor)
            es_error_temporal = e.code in (429, 500, 502, 503, 504)
            if not es_error_temporal or intento == max_reintentos:
                raise RuntimeError(
                    f"Error definitivo de la API de Gemini (Código {e.code}): {e.message}"
                ) from e


            espera_exponencial = retardo_base * (2 ** intento)
            jitter = random.uniform(0, 0.5 * espera_exponencial)
            tiempo_espera = espera_exponencial + jitter

            print(
                f"[Aviso] Error temporal {e.code} en intento {intento + 1}/{max_reintentos}. "
                f"Reintentando en {tiempo_espera:.2f} segundos..."
            )
            time.sleep(tiempo_espera)

        except Exception as e:

            if intento == max_reintentos:
                raise
            tiempo_espera = (retardo_base * (2 ** intento)) + random.uniform(0, 0.5)
            print(f"[Aviso] Error inesperado: {e}. Reintentando en {tiempo_espera:.2f}s...")
            time.sleep(tiempo_espera)


# 4. Ejecución de prueba del servicio
if __name__ == "__main__":
    tickets_prueba = [
        "Hello! My order #88412 was supposed to arrive three days ago and the tracking link hasn't updated since Monday. I need it for a gift tomorrow!",
        "Hola, compré una chaqueta talla M pero me queda un poco grande. ¿Cómo puedo tramitar el cambio o la devolución?",
        "Hi, do you know if the wireless headphones model X200 are compatible with PS5?"
    ]

    for idx, ticket in enumerate(tickets_prueba, start=1):
        print(f"\n--- Procesando Ticket #{idx} ---")
        print(f"Entrada: {ticket}")
        try:
            resultado_json = analizar_ticket_con_reintentos(ticket)
            print("Salida JSON estructurada:")
            print(json.dumps(resultado_json, indent=2, ensure_ascii=False))
        except Exception as error:
            print(f"Fallo al procesar el ticket: {error}")
