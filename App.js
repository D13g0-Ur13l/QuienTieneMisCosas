import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  TouchableOpacity,
  FlatList,
  Image,
  Modal,
  Alert,
  ScrollView,
  SafeAreaView,
  StatusBar,
  Linking,
  Platform,
  RefreshControl
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Accelerometer } from 'expo-sensors';
import * as api from './api';

const THEME = {
  primary: '#6E2142',        // Borgoña / Vino principal
  primaryLight: '#FAF0F3',   // Rosa pastel tenue
  background: '#FCF8F9',     // Fondo pantallas
  cardBg: '#FFFFFF',         // Blanco tarjetas
  cardBorder: '#F2DFE5',     // Borde sutil
  textDark: '#2C1820',       // Título oscuro
  textMuted: '#8E737D',      // Subtexto grisáceo
  accentRed: '#F87171',      // Tag Vencido
  accentYellow: '#FBBF24',   // Tag Por vencer
  accentGreen: '#34D399',    // Tag En plazo
  bgRed: '#FEE2E2',          // Fondo tag vencido
  bgYellow: '#FEF3C7',       // Fondo tag por vencer
  bgGreen: '#D1FAE5',        // Fondo tag en plazo
};

// Alert.alert no hace nada en el navegador, por eso usamos estos dos ayudantes
const avisar = (titulo, mensaje) => {
  if (Platform.OS === 'web') window.alert(mensaje ? `${titulo}\n\n${mensaje}` : titulo);
  else Alert.alert(titulo, mensaje);
};

const confirmar = (titulo, mensaje, textoOk, alAceptar) => {
  if (Platform.OS === 'web') {
    if (window.confirm(`${titulo}\n\n${mensaje}`)) alAceptar();
    return;
  }
  Alert.alert(titulo, mensaje, [
    { text: 'Cancelar', style: 'cancel' },
    { text: textoOk, style: 'destructive', onPress: alAceptar },
  ]);
};

export default function App() {
  const [tabActual, setTabActual] = useState('inicio');
  const [prestamos, setPrestamos] = useState([]);

  // Modales
  const [modalNuevoVisible, setModalNuevoVisible] = useState(false);
  const [modalDetalleVisible, setModalDetalleVisible] = useState(false);
  const [itemSeleccionado, setItemSeleccionado] = useState(null);

  // Formulario nuevo préstamo
  const [objeto, setObjeto] = useState('');
  const [persona, setPersona] = useState('');
  const [telefono, setTelefono] = useState('');
  const [dias, setDias] = useState('7');
  const [nota, setNota] = useState('');
  const [foto, setFoto] = useState(null);
  const [fotoBase64, setFotoBase64] = useState(null);
  const [editandoId, setEditandoId] = useState(null); // null = nuevo préstamo

  // Personas guardadas (se eligen al prestar y se administran en la pestaña Personas)
  const [usuarioId, setUsuarioId] = useState(null); // persona elegida en el formulario
  const [sugerencias, setSugerencias] = useState([]);
  const [hayMasSugerencias, setHayMasSugerencias] = useState(false);
  const [personas, setPersonas] = useState([]);
  const [modalPersonaVisible, setModalPersonaVisible] = useState(false);
  const [personaSel, setPersonaSel] = useState(null); // null = persona nueva
  const [pNombre, setPNombre] = useState('');
  const [pTelefono, setPTelefono] = useState('');
  const [prestamosPersona, setPrestamosPersona] = useState([]);
  // Editor dentro del formulario: corregir nombre o teléfono sin salir de la pantalla
  const [editorPersonaId, setEditorPersonaId] = useState(null);
  const [eNombre, setENombre] = useState('');
  const [eTelefono, setETelefono] = useState('');
  const [recargaSug, setRecargaSug] = useState(0); // sube de valor para volver a pedir las sugerencias

  // Sensor 1 (GPS): ubicación del préstamo en el formulario
  const [ubicacion, setUbicacion] = useState(null); // { latitud, longitud, lugar }
  const [obteniendoUbicacion, setObteniendoUbicacion] = useState(false);

  // Sensor 2 (acelerómetro): aviso al actualizar la lista agitando el celular
  const [avisoSensor, setAvisoSensor] = useState('');
  const [actualizando, setActualizando] = useState(false);
  const [diasInicial, setDiasInicial] = useState('7');

  // Buscador
  const [busqueda, setBusqueda] = useState('');

  useEffect(() => {
    cargarPrestamos();
  }, []);

  // ---------- PERSONAS GUARDADAS ----------
  // En iOS no se puede abrir un modal mientras otro se está cerrando
  const abrirDespues = (fn) => setTimeout(fn, Platform.OS === 'ios' ? 450 : 0);

  // Sugerencias mientras escribes en el formulario: cada palabra debe coincidir
  // ("grecia per" encuentra a "Grecia Pérez López" pero no a "Grecia Morales").
  // Con el campo vacío muestra a las personas más frecuentes.
  useEffect(() => {
    if (!modalNuevoVisible || usuarioId) {
      setSugerencias([]);
      return undefined;
    }
    const texto = persona.trim();
    const espera = setTimeout(async () => {
      try {
        const filtros = texto ? { q: texto, limite: '7' } : { orden: 'frecuentes', limite: '7' };
        const lista = await api.listarUsuarios(filtros);
        setHayMasSugerencias(lista.length > 6);
        setSugerencias(lista.slice(0, 6));
      } catch (e) {
        setSugerencias([]);
      }
    }, 250);
    return () => clearTimeout(espera);
  }, [persona, usuarioId, modalNuevoVisible, recargaSug]);

  const alEscribirPersona = (texto) => {
    setPersona(texto);
    setUsuarioId(null);
  };

  const elegirPersona = (u) => {
    setUsuarioId(u.id);
    setPersona(u.nombre);
    setTelefono(u.telefono);
    setSugerencias([]);
  };

  const quitarPersonaElegida = () => {
    setUsuarioId(null);
    setPersona('');
    setTelefono('');
  };

  // ---- Corregir una persona desde el propio formulario ----
  const abrirEditorInline = (u) => {
    setEditorPersonaId(u.id);
    setENombre(u.nombre);
    setETelefono(u.telefono);
  };

  const guardarEditorInline = async () => {
    if (!eNombre.trim() || !eTelefono.trim()) {
      avisar('Faltan datos', 'Escribe el nombre completo y el teléfono.');
      return;
    }
    try {
      const nueva = await api.actualizarUsuario(editorPersonaId, {
        nombre: eNombre.trim(),
        telefono: eTelefono.replace(/\D/g, ''),
      });
      // si es la persona elegida en el formulario, se actualizan sus datos en pantalla
      if (usuarioId === nueva.id) {
        setPersona(nueva.nombre);
        setTelefono(nueva.telefono);
      }
    } catch (e) {
      avisar('No se pudo guardar', e.message);
      return;
    }
    setEditorPersonaId(null);
    setRecargaSug((n) => n + 1);
    cargarPrestamos();
    cargarPersonas(busqueda);
  };

  // Elimina a la persona de la base de datos (si tiene préstamos, también los elimina, con confirmación)
  const borrarPersona = (u, alTerminar) => {
    const n = u.total_prestamos || 0;
    const mensaje =
      n > 0
        ? `"${u.nombre}" tiene ${n} préstamo(s) registrado(s). Si continúas, se eliminan también esos préstamos y sus fotos. Esta acción no se puede deshacer.`
        : `¿Eliminar a "${u.nombre}" de tus personas guardadas?`;
    confirmar('Eliminar persona', mensaje, n > 0 ? 'Eliminar todo' : 'Eliminar', async () => {
      try {
        await api.eliminarUsuario(u.id, n > 0);
      } catch (e) {
        avisar('No se pudo eliminar', e.message);
        return;
      }
      if (alTerminar) alTerminar();
      setRecargaSug((x) => x + 1);
      cargarPersonas(busqueda);
      cargarPrestamos();
    });
  };

  const eliminarPersonaDelFormulario = (u) =>
    borrarPersona(u, () => {
      if (editorPersonaId === u.id) setEditorPersonaId(null);
      if (usuarioId === u.id) {
        if (editandoId) cerrarFormulario(); // el préstamo que se editaba ya no existe
        else quitarPersonaElegida();
      }
    });

  const renderEditorPersona = () => (
    <View style={styles.editorInline}>
      <Text style={styles.labelFigma}>Nombre completo</Text>
      <TextInput style={styles.inputFigma} value={eNombre} onChangeText={setENombre} />
      <Text style={styles.labelFigma}>Teléfono (WhatsApp)</Text>
      <TextInput style={styles.inputFigma} keyboardType="phone-pad" value={eTelefono} onChangeText={setETelefono} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <TouchableOpacity style={[styles.btnEditar, { paddingVertical: 12 }]} onPress={() => setEditorPersonaId(null)}>
          <Text style={styles.btnEditarTexto}>Cancelar</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.btnEditar, styles.btnGuardarEditor]} onPress={guardarEditorInline}>
          <Text style={[styles.btnEditarTexto, { color: '#FFF' }]}>Guardar</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  // Lista de la pestaña Personas (con búsqueda)
  const cargarPersonas = async (q = '') => {
    try {
      setPersonas(await api.listarUsuarios(q.trim() ? { q: q.trim() } : {}));
    } catch (e) {
      avisar('Sin conexión con el servidor', e.message);
    }
  };

  useEffect(() => {
    if (tabActual !== 'personas') return undefined;
    const espera = setTimeout(() => cargarPersonas(busqueda), 250);
    return () => clearTimeout(espera);
  }, [tabActual, busqueda]);

  const abrirPersonaNueva = () => {
    setPersonaSel(null);
    setPNombre('');
    setPTelefono('');
    setPrestamosPersona([]);
    setModalPersonaVisible(true);
  };

  const abrirPersona = async (u) => {
    setPersonaSel(u);
    setPNombre(u.nombre);
    setPTelefono(u.telefono);
    setPrestamosPersona([]);
    setModalPersonaVisible(true);
    try {
      setPrestamosPersona(await api.listarPrestamos({ usuarioId: String(u.id) }));
    } catch (e) {
      /* se muestra la ficha sin historial */
    }
  };

  const guardarPersona = async () => {
    if (!pNombre.trim() || !pTelefono.trim()) {
      avisar('Faltan datos', 'Escribe el nombre completo y el teléfono.');
      return;
    }
    try {
      const datos = { nombre: pNombre.trim(), telefono: pTelefono.replace(/\D/g, '') };
      if (personaSel) await api.actualizarUsuario(personaSel.id, datos);
      else await api.crearUsuario(datos);
    } catch (e) {
      avisar('No se pudo guardar', e.message);
      return;
    }
    setModalPersonaVisible(false);
    cargarPersonas(busqueda);
    cargarPrestamos();
  };

  const eliminarPersona = () => borrarPersona(personaSel, () => setModalPersonaVisible(false));

  // Abre el formulario de préstamo con la persona ya elegida
  const prestarA = (u) => {
    setModalPersonaVisible(false);
    limpiarFormulario();
    setEditandoId(null);
    setUsuarioId(u.id);
    setPersona(u.nombre);
    setTelefono(u.telefono);
    abrirDespues(() => setModalNuevoVisible(true));
  };

  // ---------- SENSOR 2: ACELERÓMETRO ----------
  // Dos sacudidas cortas del celular actualizan la lista desde el servidor.
  // Sirve para ver al instante lo que se registró desde otro dispositivo.
  useEffect(() => {
    let suscripcion = null;
    let activo = true;
    let picos = [];
    let ultimaActualizacion = 0;

    Accelerometer.isAvailableAsync()
      .then((disponible) => {
        if (!disponible || !activo) return;
        Accelerometer.setUpdateInterval(100);
        suscripcion = Accelerometer.addListener(({ x, y, z }) => {
          const fuerzaG = Math.sqrt(x * x + y * y + z * z); // en reposo vale ≈ 1 g
          if (fuerzaG < 2.2) return;
          const ahora = Date.now();
          picos = picos.filter((t) => ahora - t < 1200);
          if (!picos.length || ahora - picos[picos.length - 1] > 250) picos.push(ahora);
          if (picos.length >= 2 && ahora - ultimaActualizacion > 3000) {
            picos = [];
            ultimaActualizacion = ahora;
            cargarPrestamos().then((ok) => {
              if (ok) {
                setAvisoSensor('↻ Lista actualizada');
                setTimeout(() => setAvisoSensor(''), 2200);
              }
            });
          }
        });
      })
      .catch(() => {});

    return () => {
      activo = false;
      if (suscripcion) suscripcion.remove();
    };
  }, []);

  // Actualizar jalando la lista hacia abajo (alternativa al sensor)
  const actualizarJalando = async () => {
    setActualizando(true);
    await cargarPrestamos();
    setActualizando(false);
  };

  // ---------- SENSOR 1: GPS ----------
  const capturarUbicacion = async () => {
    setObteniendoUbicacion(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        avisar('Permiso necesario', 'Activa el permiso de ubicación para guardar dónde prestaste el objeto.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      let lugar = null;
      try {
        const [d] = await Location.reverseGeocodeAsync(pos.coords);
        if (d) lugar = [d.street, d.district || d.subregion, d.city].filter(Boolean).join(', ') || null;
      } catch (e) {
        /* sin dirección: se guardan solo las coordenadas */
      }
      setUbicacion({
        latitud: Number(pos.coords.latitude.toFixed(7)),
        longitud: Number(pos.coords.longitude.toFixed(7)),
        lugar,
      });
    } catch (e) {
      avisar('No se pudo obtener la ubicación', 'Revisa que el GPS esté encendido e inténtalo de nuevo.');
    } finally {
      setObteniendoUbicacion(false);
    }
  };

  const verEnMapa = (item) => {
    const url = `https://www.google.com/maps/search/?api=1&query=${item.latitud},${item.longitud}`;
    Linking.openURL(url).catch(() =>
      avisar('No se pudo abrir el mapa', `Coordenadas: ${item.latitud}, ${item.longitud}`)
    );
  };

  // Lee los préstamos desde la API REST (base de datos MySQL)
  const cargarPrestamos = async () => {
    try {
      const datos = await api.listarPrestamos();
      setPrestamos(datos);
      return true;
    } catch (e) {
      avisar('Sin conexión con el servidor', e.message);
      return false;
    }
  };

  const seleccionarFoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      avisar('Permiso necesario', 'Requerimos acceso a la galería para la foto del objeto.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.6,
      base64: true,
    });
    if (!res.canceled) {
      setFoto(res.assets[0].uri);
      setFotoBase64(res.assets[0].base64 || null);
    }
  };

  const limpiarFormulario = () => {
    setObjeto('');
    setPersona('');
    setTelefono('');
    setDias('7');
    setDiasInicial('7');
    setNota('');
    setFoto(null);
    setFotoBase64(null);
    setUbicacion(null);
    setUsuarioId(null);
    setSugerencias([]);
    setEditorPersonaId(null);
  };

  const abrirNuevo = () => {
    limpiarFormulario();
    setEditandoId(null);
    setModalNuevoVisible(true);
  };

  const abrirEdicion = (item) => {
    const restantes = String(Math.max(1, Math.ceil((new Date(item.devolucion) - new Date()) / 86400000)));
    setEditandoId(item.id);
    setUsuarioId(item.usuarioId ?? null);
    setObjeto(item.objeto);
    setPersona(item.persona);
    setTelefono(item.telefono || '');
    setNota(item.nota === 'Sin notas aclaratorias' ? '' : item.nota);
    setDias(restantes);
    setDiasInicial(restantes);
    setFoto(item.fotoEntrega || null);
    setFotoBase64(null);
    setUbicacion(
      item.latitud != null
        ? { latitud: item.latitud, longitud: item.longitud, lugar: item.lugar }
        : null
    );
    setModalDetalleVisible(false);
    abrirDespues(() => setModalNuevoVisible(true));
  };

  const cerrarFormulario = () => {
    setModalNuevoVisible(false);
    setEditandoId(null);
    limpiarFormulario();
  };

  // Crea un préstamo nuevo o guarda los cambios, según el modo del formulario
  const guardarFormulario = async () => {
    if (!objeto.trim() || !persona.trim() || !telefono.trim()) {
      avisar('Faltan datos', 'Por favor ingresa el objeto, la persona y su teléfono.');
      return;
    }

    if (editandoId) {
      const cambios = {
        objeto: objeto.trim(),
        persona: persona.trim(),
        telefono: telefono.replace(/\D/g, ''),
        usuarioId: usuarioId || undefined,
        nota: nota.trim(),
        latitud: ubicacion ? ubicacion.latitud : null,
        longitud: ubicacion ? ubicacion.longitud : null,
        lugar: ubicacion ? ubicacion.lugar : null,
      };
      // Solo se cambia la fecha de devolución si moviste el plazo
      if (dias !== diasInicial) {
        const nueva = new Date();
        nueva.setDate(nueva.getDate() + (parseInt(dias, 10) || 3));
        cambios.devolucion = nueva.toISOString();
      }
      try {
        await api.actualizarPrestamo(editandoId, cambios);
        if (fotoBase64) await api.subirEvidencia(editandoId, 'entrega', fotoBase64);
      } catch (e) {
        avisar('No se pudo actualizar', e.message);
        return;
      }
      cerrarFormulario();
      cargarPrestamos();
      return;
    }

    const fechaSalida = new Date();
    const fechaDev = new Date();
    fechaDev.setDate(fechaSalida.getDate() + (parseInt(dias, 10) || 3));

    try {
      await api.crearPrestamo({
        objeto: objeto.trim(),
        persona: persona.trim(),
        telefono: telefono.replace(/\D/g, ''),
        usuarioId: usuarioId || undefined,
        salida: fechaSalida.toISOString(),
        devolucion: fechaDev.toISOString(),
        nota: nota.trim(),
        fotoBase64,
        latitud: ubicacion ? ubicacion.latitud : undefined,
        longitud: ubicacion ? ubicacion.longitud : undefined,
        lugar: ubicacion ? ubicacion.lugar : undefined,
      });
    } catch (e) {
      avisar('No se pudo guardar', e.message);
      return;
    }

    cerrarFormulario();
    cargarPrestamos();
  };

  const eliminarPrestamo = (item) => {
    confirmar(
      'Eliminar préstamo',
      `¿Seguro que quieres eliminar "${item.objeto}" (${item.persona})? Esta acción no se puede deshacer.`,
      'Eliminar',
      async () => {
        try {
          await api.eliminarPrestamo(item.id);
        } catch (e) {
          avisar('No se pudo eliminar', e.message);
          return;
        }
        setModalDetalleVisible(false);
        setItemSeleccionado(null);
        cargarPrestamos();
      }
    );
  };

  const marcarDevuelto = async (id) => {
    try {
      await api.devolverPrestamo(id);
    } catch (e) {
      avisar('No se pudo actualizar', e.message);
      return;
    }
    setModalDetalleVisible(false);
    cargarPrestamos();
  };

  // Lógica inteligente de mensajes según la fecha
  const enviarMensajeInteligente = (item) => {
    if (!item.telefono) {
      avisar('Sin número', 'Este objeto no tiene teléfono asignado.');
      return;
    }

    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);

    const fechaEntrega = new Date(item.devolucion);
    fechaEntrega.setHours(0, 0, 0, 0);

    const diferenciaMs = fechaEntrega - hoy;
    const diasRestantes = Math.round(diferenciaMs / (1000 * 60 * 60 * 24));

    let mensaje = '';

    if (diasRestantes > 1) {
      mensaje = `Hola ${item.persona}, te recuerdo con tiempo que me regresas mi "${item.objeto}" el ${new Date(item.devolucion).toLocaleDateString([], { day: 'numeric', month: 'short' })} o antes si puedes. ¡Gracias!`;
    } else if (diasRestantes === 1) {
      mensaje = `Hola ${item.persona}, te recuerdo con anticipación que el día de mañana me regresas mi "${item.objeto}" (o antes si te es posible). ¡Muchas gracias!`;
    } else if (diasRestantes === 0) {
      mensaje = `Hola ${item.persona}, hoy es el día de entrega de mi "${item.objeto}". Por fa avísame para que me lo regreses. ¡Muchas gracias!`;
    } else {
      mensaje = `Hola ${item.persona}, disculpa, ya se pasó la fecha de entrega de mi "${item.objeto}". ¿Cuándo podrías regresármelo? Quedo al pendiente, gracias.`;
    }

    const numeroFinal = item.telefono.length === 10 ? `52${item.telefono}` : item.telefono;
    const url = `whatsapp://send?phone=${numeroFinal}&text=${encodeURIComponent(mensaje)}`;

    Linking.canOpenURL(url)
      .then((supported) => {
        if (supported) {
          Linking.openURL(url);
        } else {
          Linking.openURL(`https://wa.me/${numeroFinal}?text=${encodeURIComponent(mensaje)}`);
        }
      })
      .catch(() => {
        avisar('Mensaje generado', mensaje);
      });
  };

  const obtenerEstado = (fechaIso, devuelto) => {
    if (devuelto) return { texto: 'Devuelto', color: '#10B981', bg: '#D1FAE5' };
    const ahora = new Date();
    const lim = new Date(fechaIso);
    const diffDias = (lim - ahora) / (1000 * 60 * 60 * 24);

    if (diffDias < 0) {
      return { texto: 'Vencido', color: THEME.accentRed, bg: THEME.bgRed };
    } else if (diffDias <= 2) {
      return { texto: 'Por vencer', color: THEME.accentYellow, bg: THEME.bgYellow };
    } else {
      return { texto: 'En plazo', color: THEME.accentGreen, bg: THEME.bgGreen };
    }
  };

  const activos = prestamos.filter((p) => !p.devuelto);
  const totalVencidos = activos.filter((p) => obtenerEstado(p.devolucion, false).texto === 'Vencido').length;
  const totalPorVencer = activos.filter((p) => obtenerEstado(p.devolucion, false).texto === 'Por vencer').length;
  const totalEnPlazo = activos.filter((p) => obtenerEstado(p.devolucion, false).texto === 'En plazo').length;

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="dark-content" backgroundColor={THEME.background} />

      {/* PESTAÑA: INICIO */}
      {tabActual === 'inicio' && (
        <View style={styles.pantallaContainer}>
          <View style={styles.headerRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
              <Image
                source={require('./assets/logo.png')}
                style={{ width: 44, height: 44, marginRight: 10 }}
                resizeMode="contain"
                fadeDuration={0}
              />
              <View>
                <Text style={styles.headerTitulo}>Mis préstamos</Text>
                <Text style={styles.headerSub}>{activos.length} objetos por recuperar</Text>
              </View>
            </View>
            <View style={styles.headerIconBtn}>
              <Text style={{ fontSize: 18, color: THEME.textDark }}>☆</Text>
            </View>
          </View>

          {/* Semáforo */}
          <View style={styles.semaforoRow}>
            <View style={[styles.contadorCard, { backgroundColor: THEME.bgRed }]}>
              <Text style={[styles.contadorNum, { color: THEME.accentRed }]}>{totalVencidos}</Text>
              <Text style={[styles.contadorEtiqueta, { color: THEME.accentRed }]}>Vencido</Text>
            </View>
            <View style={[styles.contadorCard, { backgroundColor: THEME.bgYellow }]}>
              <Text style={[styles.contadorNum, { color: THEME.accentYellow }]}>{totalPorVencer}</Text>
              <Text style={[styles.contadorEtiqueta, { color: THEME.accentYellow }]}>Por vencer</Text>
            </View>
            <View style={[styles.contadorCard, { backgroundColor: THEME.bgGreen }]}>
              <Text style={[styles.contadorNum, { color: THEME.accentGreen }]}>{totalEnPlazo}</Text>
              <Text style={[styles.contadorEtiqueta, { color: THEME.accentGreen }]}>En plazo</Text>
            </View>
          </View>

          {Platform.OS !== 'web' && (
            <Text style={styles.ayudaSensor}>↻ Agita el teléfono dos veces para actualizar la lista</Text>
          )}

          {/* Lista */}
          <FlatList
            data={activos}
            refreshControl={<RefreshControl refreshing={actualizando} onRefresh={actualizarJalando} colors={[THEME.primary]} />}
            keyExtractor={(i) => i.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 100, paddingTop: 10 }}
            ListEmptyComponent={
              <Text style={styles.vacioTexto}>No tienes objetos prestados activos.</Text>
            }
            renderItem={({ item }) => {
              const est = obtenerEstado(item.devolucion, item.devuelto);
              return (
                <TouchableOpacity
                  style={styles.cardPrestamo}
                  onPress={() => {
                    setItemSeleccionado(item);
                    setModalDetalleVisible(true);
                  }}
                >
                  <View style={styles.cardIconBox}>
                    <Text style={{ fontSize: 18, color: THEME.primary }}>📦</Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.cardTitulo}>{item.objeto}</Text>
                    <Text style={styles.cardSub}>
                      {item.persona} • {new Date(item.devolucion).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                    </Text>
                  </View>
                  <View style={[styles.cardTag, { borderColor: est.color, backgroundColor: est.bg }]}>
                    <Text style={[styles.cardTagTexto, { color: est.color }]}>{est.texto}</Text>
                  </View>
                </TouchableOpacity>
              );
            }}
          />

          <TouchableOpacity style={styles.fabBtn} onPress={abrirNuevo}>
            <Text style={styles.fabTexto}>+</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* PESTAÑA: PERSONAS */}
      {tabActual === 'personas' && (
        <View style={styles.pantallaContainer}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.headerTitulo}>Personas</Text>
              <Text style={styles.headerSub}>Guardadas para prestar más rápido</Text>
            </View>
            <TouchableOpacity style={styles.btnNuevaPersona} onPress={abrirPersonaNueva}>
              <Text style={styles.btnNuevaPersonaTexto}>+ Nueva</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.buscadorBox}>
            <Text style={{ marginRight: 6 }}>🔍</Text>
            <TextInput
              placeholder="Buscar por nombre, apellido o teléfono"
              placeholderTextColor={THEME.textMuted}
              value={busqueda}
              onChangeText={setBusqueda}
              style={{ flex: 1, fontSize: 14 }}
            />
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 100 }}>
            {personas.length === 0 && (
              <Text style={styles.vacioTexto}>
                {busqueda.trim() ? 'Nadie coincide con la búsqueda.' : 'Aún no hay personas guardadas. Toca "+ Nueva".'}
              </Text>
            )}
            {personas.map((u) => {
              const palabras = u.nombre.split(' ').filter(Boolean);
              const iniciales = ((palabras[0] || '?')[0] + (palabras.length > 1 ? palabras[1][0] : '')).toUpperCase();
              return (
                <TouchableOpacity key={u.id} style={styles.cardPersona} onPress={() => abrirPersona(u)}>
                  <View style={styles.avatarCircle}>
                    <Text style={styles.avatarTexto}>{iniciales}</Text>
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={styles.cardTitulo}>{u.nombre}</Text>
                    <Text style={styles.cardSub}>
                      {u.telefono} · {u.pendientes > 0 ? `${u.pendientes} pendiente(s)` : 'Al día'}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      )}

      {/* PESTAÑA: HISTORIAL */}
      {tabActual === 'historial' && (
        <View style={styles.pantallaContainer}>
          <View style={styles.headerRow}>
            <View>
              <Text style={styles.headerTitulo}>Historial</Text>
              <Text style={styles.headerSub}>Objetos ya devueltos</Text>
            </View>
          </View>

          <FlatList
            data={prestamos.filter((p) => p.devuelto)}
            keyExtractor={(i) => i.id}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 100 }}
            ListEmptyComponent={
              <Text style={styles.vacioTexto}>Aún no hay devoluciones registradas.</Text>
            }
            renderItem={({ item }) => (
              <View style={styles.cardPrestamo}>
                <View style={styles.cardIconBox}>
                  <Text style={{ fontSize: 18, color: THEME.primary }}>📖</Text>
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={styles.cardTitulo}>{item.objeto}</Text>
                  <Text style={styles.cardSub}>{item.persona} • Finalizado</Text>
                </View>
                <View style={styles.checkCircle}>
                  <Text style={{ color: '#FFF', fontSize: 11, fontWeight: 'bold' }}>✓</Text>
                </View>
              </View>
            )}
          />
        </View>
      )}

      {/* BOTTOM NAVIGATION */}
      <View style={styles.bottomNav}>
        <TouchableOpacity style={styles.navItem} onPress={() => setTabActual('inicio')}>
          <Text style={{ fontSize: 20, color: tabActual === 'inicio' ? THEME.primary : THEME.textMuted }}>⌂</Text>
          <Text style={[styles.navTexto, tabActual === 'inicio' && styles.navTextoActivo]}>Inicio</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.navItem} onPress={() => setTabActual('personas')}>
          <Text style={{ fontSize: 20, color: tabActual === 'personas' ? THEME.primary : THEME.textMuted }}>👥</Text>
          <Text style={[styles.navTexto, tabActual === 'personas' && styles.navTextoActivo]}>Personas</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.navItem} onPress={() => setTabActual('historial')}>
          <Text style={{ fontSize: 20, color: tabActual === 'historial' ? THEME.primary : THEME.textMuted }}>🕒</Text>
          <Text style={[styles.navTexto, tabActual === 'historial' && styles.navTextoActivo]}>Historial</Text>
        </TouchableOpacity>
      </View>

      {avisoSensor ? (
        <View style={styles.bannerSensor} pointerEvents="none">
          <Text style={styles.bannerSensorTexto}>{avisoSensor}</Text>
        </View>
      ) : null}

      {/* MODAL: PERSONA (nueva / editar) */}
      <Modal visible={modalPersonaVisible} animationType="slide" onRequestClose={() => setModalPersonaVisible(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: THEME.background }}>
          <View style={[styles.modalHeader, { paddingHorizontal: 20 }]}>
            <Text style={styles.modalTituloPrincipal}>{personaSel ? 'Persona' : 'Nueva persona'}</Text>
            <TouchableOpacity onPress={() => setModalPersonaVisible(false)} style={styles.modalCerrarBtn}>
              <Text style={{ fontSize: 16, color: THEME.primary }}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={{ paddingHorizontal: 20 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.labelFigma}>Nombre completo</Text>
            <TextInput
              style={styles.inputFigma}
              placeholder="Ej. Grecia Pérez López"
              value={pNombre}
              onChangeText={setPNombre}
            />

            <Text style={styles.labelFigma}>Teléfono (WhatsApp)</Text>
            <TextInput
              style={styles.inputFigma}
              placeholder="Ej. 9981234567"
              keyboardType="phone-pad"
              value={pTelefono}
              onChangeText={setPTelefono}
            />

            <TouchableOpacity style={styles.btnPrimarioVino} onPress={guardarPersona}>
              <Text style={styles.btnPrimarioTexto}>{personaSel ? 'Guardar cambios' : 'Guardar persona'}</Text>
            </TouchableOpacity>

            {personaSel && (
              <>
                <TouchableOpacity style={[styles.btnMapa, { marginTop: 12 }]} onPress={() => prestarA(personaSel)}>
                  <Text style={styles.btnMapaTexto}>+ Prestarle algo</Text>
                </TouchableOpacity>

                <Text style={[styles.labelFigma, { marginTop: 22 }]}>Sus préstamos</Text>
                {prestamosPersona.length === 0 && <Text style={styles.cardSub}>Todavía no tiene préstamos.</Text>}
                {prestamosPersona.map((p) => {
                  const est = obtenerEstado(p.devolucion, p.devuelto);
                  return (
                    <View key={p.id} style={styles.cardPersona}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.cardTitulo}>{p.objeto}</Text>
                        <Text style={styles.cardSub}>Devolución: {new Date(p.devolucion).toLocaleDateString('es-MX')}</Text>
                      </View>
                      <View style={{ backgroundColor: est.bg, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 10 }}>
                        <Text style={{ color: est.color, fontSize: 12, fontWeight: '600' }}>{est.texto}</Text>
                      </View>
                    </View>
                  );
                })}

                <TouchableOpacity style={[styles.btnEliminar, { marginTop: 16, flex: 0 }]} onPress={eliminarPersona}>
                  <Text style={styles.btnEliminarTexto}>🗑 Eliminar persona</Text>
                </TouchableOpacity>
              </>
            )}
            <View style={{ height: 40 }} />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* MODAL: NUEVO PRÉSTAMO */}
      <Modal visible={modalNuevoVisible} animationType="slide">
        <SafeAreaView style={{ flex: 1, backgroundColor: THEME.background }}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTituloPrincipal}>{editandoId ? 'Editar préstamo' : 'Nuevo préstamo'}</Text>
            <TouchableOpacity onPress={cerrarFormulario} style={styles.modalCerrarBtn}>
              <Text style={{ fontSize: 16, color: THEME.primary }}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={{ paddingHorizontal: 20 }} keyboardShouldPersistTaps="handled">
            <TouchableOpacity style={styles.fotoContainer} onPress={seleccionarFoto}>
              {foto ? (
                <Image source={{ uri: foto }} style={styles.fotoPreview} />
              ) : (
                <View style={{ alignItems: 'center' }}>
                  <Text style={{ fontSize: 28, color: THEME.textMuted }}>📷</Text>
                  <Text style={styles.fotoTexto}>Foto al entregar</Text>
                </View>
              )}
            </TouchableOpacity>

            <Text style={styles.labelFigma}>Objeto</Text>
            <TextInput
              style={styles.inputFigma}
              placeholder="Ej. Taladro eléctrico, Calculadora"
              value={objeto}
              onChangeText={setObjeto}
            />

            <Text style={styles.labelFigma}>Persona</Text>
            {usuarioId && editorPersonaId === usuarioId && renderEditorPersona()}
            {usuarioId ? (
              <View style={styles.personaElegida}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.personaElegidaNombre}>✓ {persona}</Text>
                  <Text style={styles.cardSub}>Persona guardada</Text>
                </View>
                <TouchableOpacity onPress={() => abrirEditorInline({ id: usuarioId, nombre: persona, telefono })}>
                  <Text style={styles.accionPersona}>Editar</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={quitarPersonaElegida}>
                  <Text style={styles.ubicacionQuitar}>Cambiar</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <TextInput
                  style={styles.inputFigma}
                  placeholder="Busca por nombre o apellido"
                  value={persona}
                  onChangeText={alEscribirPersona}
                />
                {sugerencias.length > 0 && (
                  <View style={styles.listaSugerencias}>
                    <Text style={styles.sugerenciaTitulo}>
                      {persona.trim() ? 'Coincidencias' : 'Personas frecuentes'}
                    </Text>
                    {sugerencias.map((u) =>
                      editorPersonaId === u.id ? (
                        <View key={u.id}>{renderEditorPersona()}</View>
                      ) : (
                        <View key={u.id} style={styles.sugerenciaFila}>
                          <TouchableOpacity style={styles.sugerencia} onPress={() => elegirPersona(u)}>
                            <Text style={styles.sugerenciaNombre}>{u.nombre}</Text>
                            <Text style={styles.cardSub}>
                              {u.telefono}
                              {u.pendientes > 0 ? ` · ${u.pendientes} pendiente(s)` : ''}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.iconoAccion} onPress={() => abrirEditorInline(u)}>
                            <Text style={styles.iconoAccionTexto}>✎</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.iconoAccion} onPress={() => eliminarPersonaDelFormulario(u)}>
                            <Text style={styles.iconoAccionTexto}>🗑</Text>
                          </TouchableOpacity>
                        </View>
                      )
                    )}
                    {hayMasSugerencias && (
                      <Text style={styles.ayudaEdicion}>Hay más resultados: escribe el apellido para filtrar.</Text>
                    )}
                  </View>
                )}
                {persona.trim().length > 1 && sugerencias.length === 0 && (
                  <Text style={styles.ayudaEdicion}>Sin coincidencias: se guardará como persona nueva.</Text>
                )}
              </>
            )}

            {/* Fila de Plazo y Teléfono corregida */}
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ width: 100 }}>
                <Text style={styles.labelFigma}>Plazo (Días)</Text>
                <TextInput
                  style={styles.inputFigma}
                  keyboardType="numeric"
                  value={dias}
                  onChangeText={setDias}
                />
              </View>

              <View style={{ flex: 1 }}>
                <Text style={styles.labelFigma}>Teléfono (WhatsApp)</Text>
                <TextInput
                  style={styles.inputFigma}
                  placeholder="Ej. 9981234567"
                  keyboardType="phone-pad"
                  value={telefono}
                  onChangeText={setTelefono}
                  editable={!usuarioId}
                />
              </View>
            </View>

            <Text style={styles.labelFigma}>Nota (opcional)</Text>
            <TextInput
              style={[styles.inputFigma, { height: 70 }]}
              multiline
              placeholder="Condiciones del objeto, accesorios..."
              value={nota}
              onChangeText={setNota}
            />

            <Text style={styles.labelFigma}>Ubicación del préstamo</Text>
            {ubicacion ? (
              <View style={styles.ubicacionBox}>
                <Text style={styles.ubicacionTexto} numberOfLines={2}>
                  📍 {ubicacion.lugar || `${ubicacion.latitud.toFixed(5)}, ${ubicacion.longitud.toFixed(5)}`}
                </Text>
                <TouchableOpacity onPress={() => setUbicacion(null)}>
                  <Text style={styles.ubicacionQuitar}>Quitar</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.btnUbicacion} onPress={capturarUbicacion} disabled={obteniendoUbicacion}>
                <Text style={styles.btnUbicacionTexto}>
                  {obteniendoUbicacion ? 'Obteniendo ubicación…' : '📍 Guardar dónde lo presto (GPS)'}
                </Text>
              </TouchableOpacity>
            )}

            {editandoId && (
              <Text style={styles.ayudaEdicion}>
                Toca la foto para cambiarla. Si no mueves el plazo, se conserva la fecha de devolución actual; si lo cambias, se cuenta desde hoy.
              </Text>
            )}

            <TouchableOpacity style={styles.btnPrimarioVino} onPress={guardarFormulario}>
              <Text style={styles.btnPrimarioTexto}>{editandoId ? 'Guardar cambios' : 'Guardar préstamo'}</Text>
            </TouchableOpacity>

            <View style={{ height: 30 }} />
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* MODAL: DETALLE DEL PRÉSTAMO */}
      <Modal visible={modalDetalleVisible} animationType="slide">
        <SafeAreaView style={{ flex: 1, backgroundColor: THEME.background }}>
          {itemSeleccionado && (
            <View style={{ flex: 1, paddingHorizontal: 20 }}>
              <View style={styles.modalHeader}>
                <TouchableOpacity onPress={() => setModalDetalleVisible(false)} style={{ padding: 4 }}>
                  <Text style={{ fontSize: 20, color: THEME.primary }}>← Detalle</Text>
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false}>
                <Text style={styles.detalleNombreObjeto}>{itemSeleccionado.objeto}</Text>

                {(() => {
                  const est = obtenerEstado(itemSeleccionado.devolucion, itemSeleccionado.devuelto);
                  return (
                    <View style={[styles.badgePill, { backgroundColor: est.bg, borderColor: est.color }]}>
                      <Text style={[styles.badgePillTexto, { color: est.color }]}>
                        {est.texto} • {new Date(itemSeleccionado.devolucion).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                      </Text>
                    </View>
                  );
                })()}

                {/* Evidencia fotográfica */}
                <View style={styles.evidenciasDobleRow}>
                  <View style={styles.evidenciaCaja}>
                    {itemSeleccionado.fotoEntrega ? (
                      <Image source={{ uri: itemSeleccionado.fotoEntrega }} style={styles.evidenciaFoto} />
                    ) : (
                      <Text style={{ fontSize: 24 }}>📷</Text>
                    )}
                    <Text style={styles.evidenciaSub}>Al entregar</Text>
                  </View>
                  <View style={styles.evidenciaCaja}>
                    <Text style={{ fontSize: 24, color: THEME.textMuted }}>📷</Text>
                    <Text style={styles.evidenciaSub}>Al recibir</Text>
                  </View>
                </View>

                {/* Información */}
                <View style={styles.filaInfo}>
                  <Text style={styles.infoLabel}>Lo tiene</Text>
                  <Text style={styles.infoValor}>{itemSeleccionado.persona}</Text>
                </View>
                <View style={styles.filaInfo}>
                  <Text style={styles.infoLabel}>Teléfono</Text>
                  <Text style={styles.infoValor}>{itemSeleccionado.telefono || 'Sin registrar'}</Text>
                </View>
                <View style={styles.filaInfo}>
                  <Text style={styles.infoLabel}>Salida</Text>
                  <Text style={styles.infoValor}>{new Date(itemSeleccionado.salida).toLocaleDateString()}</Text>
                </View>
                <View style={styles.filaInfo}>
                  <Text style={styles.infoLabel}>Devolución</Text>
                  <Text style={styles.infoValor}>{new Date(itemSeleccionado.devolucion).toLocaleDateString()}</Text>
                </View>
                <View style={styles.filaInfo}>
                  <Text style={styles.infoLabel}>Nota</Text>
                  <Text style={styles.infoValor}>{itemSeleccionado.nota}</Text>
                </View>
                {itemSeleccionado.latitud != null && (
                  <>
                    <View style={styles.filaInfo}>
                      <Text style={styles.infoLabel}>Prestado en</Text>
                      <Text style={styles.infoValor}>
                        {itemSeleccionado.lugar ||
                          `${itemSeleccionado.latitud.toFixed(5)}, ${itemSeleccionado.longitud.toFixed(5)}`}
                      </Text>
                    </View>
                    <TouchableOpacity style={styles.btnMapa} onPress={() => verEnMapa(itemSeleccionado)}>
                      <Text style={styles.btnMapaTexto}>🗺 Ver en el mapa</Text>
                    </TouchableOpacity>
                  </>
                )}

                <View style={styles.burbujaMensaje}>
                  <Text style={styles.burbujaTexto}>
                    Aviso inteligente: se redactará solo según la fecha (un día antes, el mero día o vencido).
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.btnPrimarioVino}
                  onPress={() => enviarMensajeInteligente(itemSeleccionado)}
                >
                  <Text style={styles.btnPrimarioTexto}>✈ Enviar aviso por WhatsApp</Text>
                </TouchableOpacity>

                {!itemSeleccionado.devuelto && (
                  <TouchableOpacity
                    style={[styles.btnSecundarioBorde, { marginBottom: 0 }]}
                    onPress={() => marcarDevuelto(itemSeleccionado.id)}
                  >
                    <Text style={styles.btnSecundarioTexto}>✓ Marcar como devuelto</Text>
                  </TouchableOpacity>
                )}

                <View style={styles.filaAcciones}>
                  <TouchableOpacity style={styles.btnEditar} onPress={() => abrirEdicion(itemSeleccionado)}>
                    <Text style={styles.btnEditarTexto}>✎ Editar</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.btnEliminar} onPress={() => eliminarPrestamo(itemSeleccionado)}>
                    <Text style={styles.btnEliminarTexto}>🗑 Eliminar</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </View>
          )}
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: THEME.background },
  pantallaContainer: { flex: 1, paddingHorizontal: 20, paddingTop: 10 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 },
  headerTitulo: { fontSize: 24, fontWeight: '700', color: THEME.textDark },
  headerSub: { fontSize: 13, color: THEME.textMuted, marginTop: 2 },
  headerIconBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFF', justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: THEME.cardBorder },
  semaforoRow: { flexDirection: 'row', gap: 10, marginBottom: 18 },
  contadorCard: { flex: 1, paddingVertical: 12, borderRadius: 14, alignItems: 'center' },
  contadorNum: { fontSize: 18, fontWeight: '700' },
  contadorEtiqueta: { fontSize: 11, fontWeight: '600', marginTop: 2 },
  cardPrestamo: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.cardBg,
    padding: 14,
    borderRadius: 18,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: THEME.cardBorder,
  },
  cardIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: THEME.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardTitulo: { fontSize: 15, fontWeight: '700', color: THEME.textDark },
  cardSub: { fontSize: 12, color: THEME.textMuted, marginTop: 3 },
  cardTag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, borderWidth: 1 },
  cardTagTexto: { fontSize: 11, fontWeight: '600' },
  fabBtn: {
    position: 'absolute',
    right: 20,
    bottom: 80,
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: THEME.primary,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
  },
  fabTexto: { color: '#FFF', fontSize: 26, fontWeight: 'bold' },
  bottomNav: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 64,
    backgroundColor: '#FFF',
    borderTopWidth: 1,
    borderTopColor: THEME.cardBorder,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  navItem: { alignItems: 'center' },
  navTexto: { fontSize: 11, color: THEME.textMuted, marginTop: 2 },
  navTextoActivo: { color: THEME.primary, fontWeight: '700' },
  buscadorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 44,
    borderWidth: 1,
    borderColor: THEME.cardBorder,
    marginBottom: 16,
  },
  cardPersona: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: THEME.cardBorder,
    marginBottom: 10,
  },
  avatarCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: THEME.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarTexto: { color: THEME.primary, fontWeight: '700', fontSize: 14 },
  checkCircle: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#10B981', justifyContent: 'center', alignItems: 'center' },
  vacioTexto: { textAlign: 'center', marginTop: 40, color: THEME.textMuted },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14 },
  modalTituloPrincipal: { fontSize: 20, fontWeight: '700', color: THEME.textDark },
  modalCerrarBtn: { width: 32, height: 32, borderRadius: 16, backgroundColor: THEME.primaryLight, justifyContent: 'center', alignItems: 'center' },
  fotoContainer: {
    height: 110,
    backgroundColor: THEME.primaryLight,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: THEME.cardBorder,
    borderStyle: 'dashed',
  },
  fotoTexto: { color: THEME.primary, fontSize: 12, marginTop: 4, fontWeight: '600' },
  fotoPreview: { width: '100%', height: '100%', borderRadius: 16 },
  labelFigma: { fontSize: 12, color: THEME.textMuted, marginBottom: 6, fontWeight: '600' },
  inputFigma: {
    backgroundColor: '#FFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: THEME.cardBorder,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    marginBottom: 14,
  },
  btnPrimarioVino: {
    backgroundColor: THEME.primary,
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 10,
  },
  btnPrimarioTexto: { color: '#FFF', fontSize: 15, fontWeight: '700' },
  btnSecundarioBorde: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.cardBorder,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 10,
    backgroundColor: '#FFF',
    marginBottom: 30,
  },
  btnSecundarioTexto: { color: THEME.textDark, fontSize: 14, fontWeight: '600' },
  detalleNombreObjeto: { fontSize: 26, fontWeight: '800', color: THEME.textDark, marginTop: 4 },
  badgePill: { alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 14, borderWidth: 1, marginTop: 8, marginBottom: 16 },
  badgePillTexto: { fontSize: 12, fontWeight: '600' },
  evidenciasDobleRow: { flexDirection: 'row', gap: 12, marginBottom: 18 },
  evidenciaCaja: {
    flex: 1,
    height: 90,
    backgroundColor: THEME.primaryLight,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: THEME.cardBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  evidenciaFoto: { width: '100%', height: '100%', borderRadius: 14 },
  evidenciaSub: { fontSize: 11, color: THEME.textMuted, marginTop: 4 },
  filaInfo: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#F3E8EC' },
  infoLabel: { fontSize: 13, color: THEME.textMuted },
  infoValor: { fontSize: 13, fontWeight: '600', color: THEME.textDark },
  burbujaMensaje: {
    backgroundColor: THEME.primaryLight,
    padding: 14,
    borderRadius: 14,
    marginVertical: 16,
    borderWidth: 1,
    borderColor: THEME.cardBorder,
  },
  burbujaTexto: { fontSize: 13, color: THEME.primary, fontStyle: 'italic', lineHeight: 18 },
  ayudaEdicion: { fontSize: 12, color: THEME.textMuted, marginTop: 4, lineHeight: 17 },
  filaAcciones: { flexDirection: 'row', gap: 12, marginTop: 12, marginBottom: 30 },
  btnEditar: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.primary,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: '#FFF',
  },
  btnEditarTexto: { color: THEME.primary, fontSize: 14, fontWeight: '600' },
  btnEliminar: {
    flex: 1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#B42318',
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
  },
  btnEliminarTexto: { color: '#B42318', fontSize: 14, fontWeight: '600' },
  ayudaSensor: { fontSize: 12, color: THEME.textMuted, marginTop: 8, textAlign: 'center' },
  bannerSensor: {
    position: 'absolute',
    top: 64,
    alignSelf: 'center',
    backgroundColor: THEME.primary,
    paddingVertical: 8,
    paddingHorizontal: 18,
    borderRadius: 20,
    zIndex: 10,
  },
  bannerSensorTexto: { color: '#FFF', fontSize: 13, fontWeight: '600' },
  btnUbicacion: {
    borderWidth: 1,
    borderColor: THEME.primary,
    borderStyle: 'dashed',
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    backgroundColor: THEME.primaryLight,
  },
  btnUbicacionTexto: { color: THEME.primary, fontSize: 14, fontWeight: '600' },
  ubicacionBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: THEME.cardBorder,
    borderRadius: 14,
    padding: 12,
    backgroundColor: '#FFF',
  },
  ubicacionTexto: { flex: 1, color: THEME.textDark, fontSize: 13 },
  ubicacionQuitar: { color: '#B42318', fontSize: 13, fontWeight: '600' },
  btnMapa: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: THEME.primary,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 10,
    backgroundColor: '#FFF',
  },
  btnMapaTexto: { color: THEME.primary, fontSize: 14, fontWeight: '600' },
  btnNuevaPersona: { backgroundColor: THEME.primary, paddingVertical: 9, paddingHorizontal: 16, borderRadius: 14 },
  btnNuevaPersonaTexto: { color: '#FFF', fontSize: 14, fontWeight: '600' },
  personaElegida: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: THEME.primary,
    borderRadius: 14,
    padding: 12,
    backgroundColor: THEME.primaryLight,
    marginBottom: 12,
  },
  personaElegidaNombre: { color: THEME.textDark, fontSize: 15, fontWeight: '700' },
  listaSugerencias: {
    borderWidth: 1,
    borderColor: THEME.cardBorder,
    borderRadius: 14,
    backgroundColor: '#FFF',
    marginTop: -4,
    marginBottom: 12,
    paddingBottom: 6,
  },
  sugerenciaTitulo: { fontSize: 11, color: THEME.textMuted, fontWeight: '600', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4 },
  sugerencia: { flex: 1, paddingVertical: 9, paddingHorizontal: 14 },
  sugerenciaNombre: { fontSize: 14, color: THEME.textDark, fontWeight: '600' },
  sugerenciaFila: { flexDirection: 'row', alignItems: 'center' },
  iconoAccion: { paddingHorizontal: 10, paddingVertical: 8 },
  iconoAccionTexto: { fontSize: 17, color: THEME.primary },
  accionPersona: { color: THEME.primary, fontSize: 13, fontWeight: '600' },
  editorInline: {
    borderWidth: 1,
    borderColor: THEME.primary,
    borderRadius: 14,
    backgroundColor: '#FFF',
    padding: 12,
    marginBottom: 12,
  },
  btnGuardarEditor: { backgroundColor: THEME.primary, paddingVertical: 12 },
});
