# NIDO PC · la app de escritorio

Esta carpeta es la carcasa Electron de NIDO PC. El README del
proyecto vive en la raíz del repositorio:
[../README.md](../README.md); su sección «Instalación /
Installation» trae la instalación, la verificación por huella
y el aviso de SmartScreen. La arquitectura vive en
[docs/ARCHITECTURE.md](https://github.com/Nido007-cmyk/Nido008/blob/main/docs/ARCHITECTURE.md)
(la cara pública del proyecto).

Para trabajar en esta carpeta:

```bash
npm install
npm run build:vite   # compila el núcleo y el renderizador
npm run dist:dir     # empaqueta la app (directorio)
npm run bench        # el banco de la carcasa
npm run hardening    # la suite de endurecimiento
```

No hay `npm start`: la app se ejecuta desde el paquete
construido, como la usa la persona que la instala.
