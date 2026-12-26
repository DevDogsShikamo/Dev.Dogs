// Everyday Spanish words that the attendance reader does not use. They are here so that a real word is never taken for a
// misspelt dog or verb: "sala" is not Nala, "pelearon" is not "pasearon". Without accents, as norm() leaves them.
export const REALES = new Set(`
abajo abre abrio abrir abuela abuelita abuelito abuelo abuelos acaba acabo adelante agarro agenda alcanza alergia alta alto
amable amarillo amor ancha anda andaba ando animal animales animo ano anos anota anotar anote apartamento aprendio apunta apunte
apto aquella arena arregla arreglo arriba asusto atras auto avena avenida avisa avisame avisan avisaron avisas avise avisen aviso
ayuda ayudo azul baja bajar balcon banar bane bano banco barato barrio barro basura baul bebe bella bello besos bici blanca blanco
boca bola bolsa bolsas bono borde bosque bota botas botella bozal brava bravo brazo brinca broma brusco burro bus busca buscar busco
cabe cabeza cabra cada cadera cae caer caida caja calma calmo calor cama cambia cambio camina caminar camino camion camisa campo
canasta cancha canso canta cara cargo carino carne caro carrera carro carta caso cayo cedula celular cena centro cerca cerrado cerro
chaqueta charla charlo cielo cierra cinta ciudad clase cliente clientes cobija cobra cobrar cobro cocina coge cogi cojin cola colas
colgo collar color coma come comer comi comida compre compro conjunto conoce conozco consulta contar contesta conto contrato copa
corazon corre correo correr corrio corta corto costo cruce cruza cuadra cuadras cubo cuello cuenta cuento cuerda cuero cuida
cuidado cuidar cuido culpa cumple cumplio cuna cura curso da daba dama dame dan dano dar datos dedo deja dejalo dejar deje demora
demoro dentro derecha detalle deuda devolvi devolvio devuelve dicen diente dientes diga digame dime dinero dio direccion doctor
doctora dolor dosis doy ducha duele duena duenas dueno duenos duerme dulce duna duras duro durmio echo edad edificio efectivo
ejemplo empezo empieza empresa encanta encontre encontro energia entiendo entra entrada entrar entro equipo escalera escribe
escribi escribio escucha escuela espalda espera espere espero esposa esposo esquina estomago estoy estuve examen explico facil
factura familia fama feo fiebre fiesta fila filo fino firma flaca flaco flor flores fondo foto fotos frente fresa frio fruta fuego
fuente fuerte fuga funciona gafas gala galleta galletas gana ganas gano garganta garrapata garrapatas gasto gata gato gatos gente
gira gol golpe goma gorda gordo gorra gorro gota gotas grama grande grandes grave gris grito guante guapo guarderia guardia guia
gusta gusto habla hablamos hablar hable hablo haga hagan hago hambre haran hare haria hasta hecha herida herido hermana hermano
hija hijo hijos historia hoja hombre horario hospital hotel hueco hueso huele idea iglesia inicia inicio inquieta inquieto intento
invito inyeccion jabon jala jalo jamon jardin jaula joven juega juego jugar jugo juguete junta junto juntos justo kilo kilos labio
lado ladra ladro lago lame lamio lana lancha larga largo lata lava lavar lavo leche lejos lengua lenta lento leo leyo libra libre
limpia limpio linea lisa liso llama llamada llamar llame llamo llanta llave llaves llega llegada llegar llegue llena lleno lleva
llevan llevar lleve llevo llora lloro lobby loca loco lodo loma lomo lona lote luz macho madre mala maleta malo mancha manda mandar
mande mano manos mapa marca marcar mareado marque masa medica medicina medico media medio mejoro mente mercado mes mesa meses meta
mete metio metro miedo mitad moda modo mojada mojado mojo molesto momento moneda mono montana monte mordio moro moto motos muerde
muerto mujer multa mundo muneca muro musica nariz nave necesita necesito negocio nervioso nerviosa nieta nieto nieve ninos nivel
nombre nombres nota noto nube nueva nuevo nuevos numero oficina oido ojo ojos ola olas olor olvida olvido onda orden oreja orejas
orina orino oro oso oyo paga pagan pagar pago pague pala palabra palma palo palos pan panal panuelo papel paquete par para parada
pared pareja parece paro parte partido pasada pasado pasados pasadas pasamos pasar pasaron pase paseador paseadora paseadores pasear
paseos pasta pastilla pasto pata patas patio patita patitas pecho pedi pedido pega pego pelaje pelea pelear peleo pelo pelos pelota
pelota pena pequena pequeno perdi perdio pereza permiso pero persona personas pesa pesado pesada pesca pescado peso pesos pide pidio
piedra piel pienso piensa pierna pies pila pino pinta pisa piscina piso pista pito plan planta plata plato playa plaza pluma pobre
podemos podria policia polvo ponche pone poner ponga pongo pollo porte porteria portero porton posible practica precio prefiere
pregunta preguntan preguntar pregunte pregunto prenda presenta presento presta presto primo prisa problema problemas profe programa
pronto propina proxima proximo prueba puente puerta puerto pulga pulgas pulso puma punta punto puro puse puso quieta quieto quita
quitar quito rabia rama ramo rampa rana raro rara rasco raza razon recibo recoge recuerda red regala regalo regla regresa regreso
reja reloj remedio res respuesta reunion revisa revisar reviso rey ria rio risa risas ritmo robo roca rodilla rojo rompio ropa rosa
rosas rota roto rueda ruido rumba saben sabes sabia sala salta salto salud saluda sana sano sangre santa seca seco segura seguro
semaforo sena senal seria serio servicio sesion siente siga sigo sigue siguio silla simple siento sirve sitio sobra sofa solto
soltar solta sombra sopa sordo sorpresa soy suave subi subio subir sube sucia sucio suelo suelta suena sueno suerte sufre susto tabla
tapa tarda tardo tarea tarifa taxi taza techo telefono tema temor tiempo tienda tierra timbre tinta tio tia tipo tira tiro toalla
toma tomar tome tomo tono tonto torre torta tos trabajo trae traer trafico traigo traje trajo trancon tranquila trata trato tren
triste trote trozo tubo tumor turno unidad urgencia urgente usa usar uso vaca vacio vacia valor vara vaso vea veces vecinos vela
velo vena venta ventana veo ver vera verano verdad verde vereda vestido vez vi via video videos vida vidrio vieja viejo viento
vigilante vio virus visita visitas vista visto vitamina vive viven vivieron vivo volver volvi volvio vomito voz vuela vuelve vuelta
yema zapato zapatos zona macho hembra cachorro mayoria varios algunos`.trim().split(/\s+/))
