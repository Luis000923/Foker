# Recuperación FSDE 2.6

Seis consultas reservadas. Medias macro a 1.000 tokens. K=3 archivos distintos en orden de selección. Precision@3 divide por tres incluso si hay menos resultados. Se conserva cada consulta, incluyendo las que no recuperaron ningún elemento. [Resultados por consulta y presupuesto](retrieval-v2.csv) · [Protocolo, límites y reproducción](../fsde/retrieval.md).

| Brazo | Recall@3 | P@3 | MRR | nDCG@3 | Recall archivos | Precisión archivos | Recall definiciones | Recall fragmentos | Tokens | Tokens marcados |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A | 0.500 | 0.167 | 0.542 | 0.500 | 0.667 | 0.444 | 0.667 | 0.667 | 491.167 | 5.500 |
| B | 0.583 | 0.278 | 0.667 | 0.546 | 0.667 | 0.144 | 0.333 | 0.250 | 835.333 | 3.333 |
| C | 0.667 | 0.278 | 0.718 | 0.661 | 0.917 | 0.293 | 0.833 | 0.833 | 862.500 | 9.000 |
| D | 0.750 | 0.333 | 0.833 | 0.770 | 0.750 | 0.833 | 0.833 | 0.667 | 26.167 | 7.167 |
| E | 0.833 | 0.389 | 0.875 | 0.827 | 1.000 | 0.316 | 1.000 | 1.000 | 862.833 | 12.167 |
| F | 0.750 | 0.333 | 0.833 | 0.713 | 0.833 | 0.595 | 0.667 | 0.583 | 463.667 | 5.833 |

## Curvas frente al presupuesto

Cada celda expresa recall de archivo / precisión de archivo / recall de fragmento. Un guion indica rechazo del presupuesto.

| Tokens | A · texto | B · histórico | C · léxico | D · AST | E · fusión | F · producción |
|---:|---|---|---|---|---|---|
| 500 | 0.67 / 0.44 / 0.67 | — | 0.83 / 0.35 / 0.83 | 0.75 / 0.83 / 0.67 | 1.00 / 0.42 / 0.92 | — |
| 1000 | 0.67 / 0.44 / 0.67 | 0.67 / 0.14 / 0.25 | 0.92 / 0.29 / 0.83 | 0.75 / 0.83 / 0.67 | 1.00 / 0.32 / 1.00 | 0.83 / 0.60 / 0.58 |
| 2000 | 0.67 / 0.44 / 0.67 | 0.67 / 0.10 / 0.25 | 1.00 / 0.24 / 1.00 | 0.75 / 0.83 / 0.67 | 1.00 / 0.25 / 1.00 | 0.83 / 0.56 / 0.58 |
| 4000 | 0.67 / 0.44 / 0.67 | 0.67 / 0.07 / 0.25 | 1.00 / 0.22 / 1.00 | 0.75 / 0.83 / 0.67 | 1.00 / 0.22 / 1.00 | 0.83 / 0.55 / 0.58 |
| 8000 | 0.75 / 0.46 / 0.75 | 0.67 / 0.07 / 0.25 | 1.00 / 0.21 / 1.00 | 0.75 / 0.83 / 0.67 | 1.00 / 0.22 / 1.00 | 0.83 / 0.54 / 0.58 |
| 16000 | 0.83 / 0.47 / 0.83 | 0.67 / 0.06 / 0.25 | 1.00 / 0.21 / 1.00 | 0.75 / 0.83 / 0.67 | 1.00 / 0.22 / 1.00 | 0.83 / 0.54 / 0.58 |

## Recursos

Consulta a 1.000 tokens en Linux. Una observación por caso y presupuesto. CPU incluye usuario y sistema, RSS es el máximo del proceso medido. Para A, RSS de rg; B/F, proceso CLI frío; C/D/E, proceso Python con el corpus y mapa ya cargados. Las rutas de texto precargan el corpus en el arnés. Los tiempos no son intercambiables entre estas condiciones. Mediana y máximo son descriptivos.

| Brazo | Pared mediana / máxima (ms) | CPU media (ms) | Pico RSS (MiB) |
|---|---:|---:|---:|
| A | 4.2 / 20.5 | 6.6 | 34.0 |
| B | 214.6 / 231.7 | 250.3 | 126.8 |
| C | 88.0 / 100.1 | 62.1 | 35.4 |
| D | 0.1 / 0.4 | 0.1 | 35.4 |
| E | 86.8 / 92.8 | 60.6 | 35.4 |
| F | 223.7 / 236.0 | 256.0 | 129.8 |

Indexación inicial, incluyendo arranque y serialización del comando map. Tamaño del JSON persistido, excluyendo cachés auxiliares.

| Fixture | Archivos AST / corpus texto | Bytes índice | Pared / CPU (ms) | Pico RSS (MiB) |
|---|---:|---:|---:|---:|
| small | 2 / 2 | 4838 | 81.92 / 109.88 | 100.7 |
| medium | 15 / 15 | 46476 | 87.08 / 123.12 | 100.2 |
| mono | 169 / 206 | 803709 | 217.9 / 574.18 | 136.3 |

## Interpretación

En la evaluación a 1.000 tokens, el motor pasa de 0,25 a 0,58 de recall de fragmentos. Las tres consultas exactas TS/JS entregan la definición y una referencia verificable. La cuarta consulta exacta es Rust y falla (3/4 global). En las dos consultas entre módulos F recupera ambos archivos, pero solo uno de los cuatro marcadores de declaración/uso. Aumentar hasta 16.000 tokens no resuelve esas omisiones. El prototipo E entrega los ocho marcadores a 1.000 con menor precisión de archivos que F. D es económico para firmas y carece de cuerpos de consumidores.

A 1.000 tokens el coste mínimo medio de pedir solo las líneas de oro ausentes es 17,2 tokens con B y 12,3 con F. No incluye la petición ni el esfuerzo de encontrar esas líneas. En F hay 15/15 referencias a nombre, archivo, línea inicial y versión validadas en evaluación, correspondientes a tres ubicaciones distintas repetidas en cinco presupuestos. El test de edición comprueba la invalidación diferencial. Los fixtures inmutables no estiman una tasa de obsolescencia en sesiones reales.

Con solo la vía literal (antes de los tests asociados de [v3](retrieval-v3.md)), v1 era idéntico al archivo histórico, SHA-256 f92302af92a7265e28ce964efe9b59507b81b7ef5dcad5b9a5963c7bbd957ed1. Recall macro 0,324603; TS/JS 0,411218; Rust 0. La mejora observada en v2 se limita a otro tipo de consulta. Estas cifras F son previas a v3; el efecto de v3 sobre estas consultas está en ese informe.
