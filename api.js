// ============================================================
//  Cliente de la API REST  ·  ¿Quién tiene mis cosas?
//  Todas las peticiones son asíncronas (fetch) hacia el backend
//  Node.js + Express + MySQL (XAMPP).
// ============================================================
import { Platform } from 'react-native';
import Constants from 'expo-constants';

const PUERTO = 3000;

// IP de tu computadora en la red Wi-Fi (la que imprime el servidor al iniciar).
// Con el APK instalado es OBLIGATORIO llenarla. Si cambias de red, actualízala y recompila.
const IP_MANUAL = '172.16.8.157';

function obtenerHost() {
  if (IP_MANUAL) return IP_MANUAL;
  if (Platform.OS === 'web') return window.location.hostname || 'localhost';
  // En Expo Go, el celular ya conoce la IP de la computadora que sirve la app
  const hostUri = Constants.expoConfig?.hostUri || Constants.expoGoConfig?.debuggerHost;
  if (hostUri) return hostUri.split(':')[0];
  return 'localhost';
}

export const API_URL = `http://${obtenerHost()}:${PUERTO}/api`;

async function peticion(ruta, opciones = {}) {
  const controlador = new AbortController();
  const limite = setTimeout(() => controlador.abort(), 15000);
  let respuesta;
  try {
    respuesta = await fetch(`${API_URL}${ruta}`, {
      ...opciones,
      headers: { 'Content-Type': 'application/json', ...(opciones.headers || {}) },
      signal: controlador.signal,
    });
  } catch (e) {
    throw new Error(`No se pudo conectar con el servidor (${API_URL}). Revisa que XAMPP (MySQL) y la API estén encendidos y que el celular esté en la misma red.`);
  } finally {
    clearTimeout(limite);
  }
  let datos = null;
  try {
    datos = await respuesta.json();
  } catch (e) {
    /* respuesta sin cuerpo */
  }
  if (!respuesta.ok) throw new Error((datos && datos.error) || `Error del servidor (${respuesta.status})`);
  return datos;
}

export const listarPrestamos = (filtros = {}) => {
  const query = new URLSearchParams(filtros).toString();
  return peticion(`/prestamos${query ? `?${query}` : ''}`);
};
export const obtenerPrestamo = (id) => peticion(`/prestamos/${id}`);
export const crearPrestamo = (datos) => peticion('/prestamos', { method: 'POST', body: JSON.stringify(datos) });
export const actualizarPrestamo = (id, datos) => peticion(`/prestamos/${id}`, { method: 'PUT', body: JSON.stringify(datos) });
export const devolverPrestamo = (id, fotoBase64 = null) =>
  peticion(`/prestamos/${id}/devolver`, { method: 'PATCH', body: JSON.stringify(fotoBase64 ? { fotoBase64 } : {}) });
export const subirEvidencia = (id, tipo, fotoBase64) =>
  peticion(`/prestamos/${id}/evidencias`, { method: 'POST', body: JSON.stringify({ tipo, fotoBase64 }) });
export const eliminarPrestamo = (id) => peticion(`/prestamos/${id}`, { method: 'DELETE' });
// Personas guardadas. filtros: { q: 'grecia per', orden: 'frecuentes', limite: '7' }
export const listarUsuarios = (filtros = {}) => {
  const query = new URLSearchParams(filtros).toString();
  return peticion(`/usuarios${query ? `?${query}` : ''}`);
};
export const crearUsuario = (datos) => peticion('/usuarios', { method: 'POST', body: JSON.stringify(datos) });
export const actualizarUsuario = (id, datos) => peticion(`/usuarios/${id}`, { method: 'PUT', body: JSON.stringify(datos) });
// forzar = true elimina también los préstamos de la persona (y sus fotos)
export const eliminarUsuario = (id, forzar = false) =>
  peticion(`/usuarios/${id}${forzar ? '?forzar=1' : ''}`, { method: 'DELETE' });