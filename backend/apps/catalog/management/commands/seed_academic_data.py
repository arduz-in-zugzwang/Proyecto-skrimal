"""
Precarga de datos académicos de prueba para SKRIMAL.

Requiere que existan previamente:
- malla_curricular.id_malla = 1 (Sistemas).
- malla_curricular.id_malla = 2 (uso temporal para IA).

"""

from datetime import date

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.academics.models import AcademicPeriod
from apps.catalog.models import (
    AcademicArea,
    Course,
    Curriculum,
    CurriculumCourse,
    CurriculumSemester,
    Prerequisite,
)


# Datos de prueba definidos directamente en Python.
# Formato: (nombre_area, estado)
AREAS = (('Programación', True),
 ('Ciencias exactas', True),
 ('Ingeniería de software', True),
 ('Ciencia informática', True),
 ('Redes y sistemas operativos', True),
 ('Idiomas', True),
 ('Electivas', True),
 ('Proyectos', True),
 ('Investigación y modalidad de graduación', True),
 ('Emprendedurismo', True),
 ('Programación y redes', True),
 ('Ciencias de datos e inteligencia artificial', True),
 ('Internet de las cosas', True),
 ('Innovación', True),
 ('Materias complementarias', True))


# Formato:
# (nombre_area, codigo_materia, nombre_materia, descripcion, creditos, estado)
# El catálogo es único y se comparte entre las dos mallas.
COURSES = (('Ciencias exactas',
  'MA1003',
  'ÁLGEBRA LINEAL',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'ÁLGEBRA LINEAL, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencia informática',
  'IS1008',
  'ALGORÍTMICA I',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'ALGORÍTMICA I, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencia informática',
  'IS1012',
  'ALGORÍTMICA II',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'ALGORÍTMICA II, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Emprendedurismo',
  'EG2024',
  'ANÁLISIS DEL ENTORNO',
  'Asignatura del área de Emprendedurismo. Aborda los fundamentos y conceptos relacionados con '
  'ANÁLISIS DEL ENTORNO, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Redes y sistemas operativos',
  'IS2008',
  'APLICACIONES CON REDES',
  'Asignatura del área de Redes y sistemas operativos. Aborda los fundamentos y conceptos '
  'relacionados con APLICACIONES CON REDES, y su aplicación en la formación académica y '
  'profesional.',
  4,
  True),
 ('Ciencia informática',
  'IS1002',
  'ARQUITECTURA Y TECNOLOGÍA DE COMPUTADORAS',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'ARQUITECTURA Y TECNOLOGÍA DE COMPUTADORAS, y su aplicación en la formación académica y '
  'profesional.',
  4,
  True),
 ('Ciencia informática',
  'IS1009',
  'AUTÓMATAS Y CALCULABILIDAD',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'AUTÓMATAS Y CALCULABILIDAD, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ingeniería de software',
  'IS3001',
  'BASES DE DATOS AVANZADAS',
  'Asignatura del área de Ingeniería de software. Aborda los fundamentos y conceptos relacionados '
  'con BASES DE DATOS AVANZADAS, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ingeniería de software',
  'IS1006',
  'BASES DE DATOS RELACIONALES',
  'Asignatura del área de Ingeniería de software. Aborda los fundamentos y conceptos relacionados '
  'con BASES DE DATOS RELACIONALES, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencias de datos e inteligencia artificial',
  'AG2006',
  'BIG DATA',
  'Asignatura del área de Ciencias de datos e inteligencia artificial. Aborda los fundamentos y '
  'conceptos relacionados con BIG DATA, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Ciencias de datos e inteligencia artificial',
  'BI1001',
  'BUSINESS INTELLIGENCE',
  'Asignatura del área de Ciencias de datos e inteligencia artificial. Aborda los fundamentos y '
  'conceptos relacionados con BUSINESS INTELLIGENCE, y su aplicación en la formación académica y '
  'profesional.',
  4,
  True),
 ('Programación',
  'IS2002',
  'CERTIFICACIÓN I',
  'Asignatura del área de Programación. Aborda los fundamentos y conceptos relacionados con '
  'CERTIFICACIÓN I, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Programación',
  'IS2007',
  'CERTIFICACIÓN II',
  'Asignatura del área de Programación. Aborda los fundamentos y conceptos relacionados con '
  'CERTIFICACIÓN II, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Programación',
  'IS3002',
  'CERTIFICACIÓN III',
  'Asignatura del área de Programación. Aborda los fundamentos y conceptos relacionados con '
  'CERTIFICACIÓN III, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Internet de las cosas',
  'IE2001',
  'CIRCUITOS ELÉCTRICOS I',
  'Asignatura del área de Internet de las cosas. Aborda los fundamentos y conceptos relacionados '
  'con CIRCUITOS ELÉCTRICOS I, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Internet de las cosas',
  'IE2004',
  'CIRCUITOS ELÉCTRICOS II',
  'Asignatura del área de Internet de las cosas. Aborda los fundamentos y conceptos relacionados '
  'con CIRCUITOS ELÉCTRICOS II, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencia informática',
  'IS2003',
  'COMPILACIÓN',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'COMPILACIÓN, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencias de datos e inteligencia artificial',
  'AG1003',
  'DATA MINING',
  'Asignatura del área de Ciencias de datos e inteligencia artificial. Aborda los fundamentos y '
  'conceptos relacionados con DATA MINING, y su aplicación en la formación académica y '
  'profesional.',
  3,
  True),
 ('Ciencias de datos e inteligencia artificial',
  'AG3005',
  'DEEP LEARNING',
  'Asignatura del área de Ciencias de datos e inteligencia artificial. Aborda los fundamentos y '
  'conceptos relacionados con DEEP LEARNING, y su aplicación en la formación académica y '
  'profesional.',
  3,
  True),
 ('Ciencias exactas',
  'MA1004',
  'ECUACIONES DIFERENCIALES',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'ECUACIONES DIFERENCIALES, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Electivas',
  'EL1001',
  'ELECTIVA I',
  'Asignatura del área de Electivas. Aborda los fundamentos y conceptos relacionados con ELECTIVA '
  'I, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Electivas',
  'EL1002',
  'ELECTIVA II',
  'Asignatura del área de Electivas. Aborda los fundamentos y conceptos relacionados con ELECTIVA '
  'II, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Electivas',
  'EL1003',
  'ELECTIVA III',
  'Asignatura del área de Electivas. Aborda los fundamentos y conceptos relacionados con ELECTIVA '
  'III, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Electivas',
  'EL1004',
  'ELECTIVA IV',
  'Asignatura del área de Electivas. Aborda los fundamentos y conceptos relacionados con ELECTIVA '
  'IV, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Electivas',
  'EL1005',
  'ELECTIVA V',
  'Asignatura del área de Electivas. Aborda los fundamentos y conceptos relacionados con ELECTIVA '
  'V, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Internet de las cosas',
  'IT3002',
  'ELECTRÓNICA APLICADA I',
  'Asignatura del área de Internet de las cosas. Aborda los fundamentos y conceptos relacionados '
  'con ELECTRÓNICA APLICADA I, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Internet de las cosas',
  'IT3004',
  'ELECTRÓNICA DIGITAL',
  'Asignatura del área de Internet de las cosas. Aborda los fundamentos y conceptos relacionados '
  'con ELECTRÓNICA DIGITAL, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Emprendedurismo',
  'AD2008',
  'EMPRENDEDURISMO',
  'Asignatura del área de Emprendedurismo. Aborda los fundamentos y conceptos relacionados con '
  'EMPRENDEDURISMO, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Idiomas',
  'H2006',
  'ENGLISH ADVANCED',
  'Asignatura del área de Idiomas. Aborda los fundamentos y conceptos relacionados con ENGLISH '
  'ADVANCED, y su aplicación en la formación académica y profesional.',
  6,
  True),
 ('Idiomas',
  'H1001',
  'ENGLISH BEGINNERS',
  'Asignatura del área de Idiomas. Aborda los fundamentos y conceptos relacionados con ENGLISH '
  'BEGINNERS, y su aplicación en la formación académica y profesional.',
  6,
  True),
 ('Idiomas',
  'H1003',
  'ENGLISH HIGH INTERMEDIATE',
  'Asignatura del área de Idiomas. Aborda los fundamentos y conceptos relacionados con ENGLISH '
  'HIGH INTERMEDIATE, y su aplicación en la formación académica y profesional.',
  6,
  True),
 ('Idiomas',
  'H1002',
  'ENGLISH INTERMEDIATE',
  'Asignatura del área de Idiomas. Aborda los fundamentos y conceptos relacionados con ENGLISH '
  'INTERMEDIATE, y su aplicación en la formación académica y profesional.',
  6,
  True),
 ('Ciencias exactas',
  'FI1001',
  'FÍSICA I',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'FÍSICA I, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencias exactas',
  'FI1002',
  'FÍSICA II',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'FÍSICA II, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ingeniería de software',
  'IS3006',
  'GESTIÓN DE PROYECTOS INFORMÁTICOS',
  'Asignatura del área de Ingeniería de software. Aborda los fundamentos y conceptos relacionados '
  'con GESTIÓN DE PROYECTOS INFORMÁTICOS, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencia informática',
  'IS3005',
  'INFOGRAFÍA',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'INFOGRAFÍA, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ingeniería de software',
  'IS1010',
  'INGENIERÍA DE SOFTWARE',
  'Asignatura del área de Ingeniería de software. Aborda los fundamentos y conceptos relacionados '
  'con INGENIERÍA DE SOFTWARE, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Emprendedurismo',
  'EG1013',
  'INNOVACIÓN Y CREATIVIDAD',
  'Asignatura del área de Emprendedurismo. Aborda los fundamentos y conceptos relacionados con '
  'INNOVACIÓN Y CREATIVIDAD, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Ciencia informática',
  'IS3003',
  'INTELIGENCIA ARTIFICIAL',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'INTELIGENCIA ARTIFICIAL, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencia informática',
  'IT1001',
  'INTRODUCCIÓN A LA EDTI',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'INTRODUCCIÓN A LA EDTI, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Ciencias de datos e inteligencia artificial',
  'IA1001',
  'INTRODUCCIÓN A LA IA',
  'Asignatura del área de Ciencias de datos e inteligencia artificial. Aborda los fundamentos y '
  'conceptos relacionados con INTRODUCCIÓN A LA IA, y su aplicación en la formación académica y '
  'profesional.',
  4,
  True),
 ('Ciencias exactas',
  'II2030',
  'INVESTIGACIÓN DE OPERACIONES I',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'INVESTIGACIÓN DE OPERACIONES I, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Ciencias exactas',
  'II2031',
  'INVESTIGACIÓN DE OPERACIONES II',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'INVESTIGACIÓN DE OPERACIONES II, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Emprendedurismo',
  'EG2025',
  'LIDERAZGO Y ÉTICA',
  'Asignatura del área de Emprendedurismo. Aborda los fundamentos y conceptos relacionados con '
  'LIDERAZGO Y ÉTICA, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Ciencia informática',
  'MA1009',
  'LÓGICA FORMAL',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'LÓGICA FORMAL, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencias de datos e inteligencia artificial',
  'AG3002',
  'MACHINE LEARNING I',
  'Asignatura del área de Ciencias de datos e inteligencia artificial. Aborda los fundamentos y '
  'conceptos relacionados con MACHINE LEARNING I, y su aplicación en la formación académica y '
  'profesional.',
  4,
  True),
 ('Ciencias de datos e inteligencia artificial',
  'AG3004',
  'MACHINE LEARNING II',
  'Asignatura del área de Ciencias de datos e inteligencia artificial. Aborda los fundamentos y '
  'conceptos relacionados con MACHINE LEARNING II, y su aplicación en la formación académica y '
  'profesional.',
  3,
  True),
 ('Ciencias exactas',
  'MA1001',
  'MATEMÁTICAS PARA INGENIERÍA I',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'MATEMÁTICAS PARA INGENIERÍA I, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencias exactas',
  'MA1002',
  'MATEMÁTICAS PARA INGENIERÍA II',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'MATEMÁTICAS PARA INGENIERÍA II, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencias exactas',
  'MA1007',
  'MÉTODOS NUMÉRICOS',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'MÉTODOS NUMÉRICOS, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Investigación y modalidad de graduación',
  'IP2006',
  'MÉTODOS Y TÉCNICAS DE INVESTIGACIÓN',
  'Asignatura del área de Investigación y modalidad de graduación. Aborda los fundamentos y '
  'conceptos relacionados con MÉTODOS Y TÉCNICAS DE INVESTIGACIÓN, y su aplicación en la formación '
  'académica y profesional.',
  3,
  True),
 ('Ingeniería de software',
  'IS2001',
  'PATRONES DE DISEÑO',
  'Asignatura del área de Ingeniería de software. Aborda los fundamentos y conceptos relacionados '
  'con PATRONES DE DISEÑO, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Investigación y modalidad de graduación',
  'IS2005',
  'PRÁCTICA DE INDUCCIÓN PROFESIONAL',
  'Asignatura del área de Investigación y modalidad de graduación. Aborda los fundamentos y '
  'conceptos relacionados con PRÁCTICA DE INDUCCIÓN PROFESIONAL, y su aplicación en la formación '
  'académica y profesional.',
  3,
  True),
 ('Investigación y modalidad de graduación',
  'IS2009',
  'PRÁCTICA INTERNA',
  'Asignatura del área de Investigación y modalidad de graduación. Aborda los fundamentos y '
  'conceptos relacionados con PRÁCTICA INTERNA, y su aplicación en la formación académica y '
  'profesional.',
  3,
  True),
 ('Investigación y modalidad de graduación',
  'PP2001',
  'PRÁCTICA PROFESIONAL I',
  'Asignatura del área de Investigación y modalidad de graduación. Aborda los fundamentos y '
  'conceptos relacionados con PRÁCTICA PROFESIONAL I, y su aplicación en la formación académica y '
  'profesional.',
  0,
  True),
 ('Investigación y modalidad de graduación',
  'PP3002',
  'PRÁCTICA PROFESIONAL II',
  'Asignatura del área de Investigación y modalidad de graduación. Aborda los fundamentos y '
  'conceptos relacionados con PRÁCTICA PROFESIONAL II, y su aplicación en la formación académica y '
  'profesional.',
  0,
  True),
 ('Proyectos',
  'IP3016',
  'PREPARACIÓN Y EVALUACIÓN DE PROYECTOS',
  'Asignatura del área de Proyectos. Aborda los fundamentos y conceptos relacionados con '
  'PREPARACIÓN Y EVALUACIÓN DE PROYECTOS, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Ciencias exactas',
  'MA1005',
  'PROBABILIDAD Y ESTADÍSTICA',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'PROBABILIDAD Y ESTADÍSTICA, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencias de datos e inteligencia artificial',
  'PN2001',
  'PROCESAMIENTO DEL LENGUAJE NATURAL',
  'Asignatura del área de Ciencias de datos e inteligencia artificial. Aborda los fundamentos y '
  'conceptos relacionados con PROCESAMIENTO DEL LENGUAJE NATURAL, y su aplicación en la formación '
  'académica y profesional.',
  4,
  True),
 ('Programación',
  'IS1011',
  'PROGRAMACIÓN FUNCIONAL',
  'Asignatura del área de Programación. Aborda los fundamentos y conceptos relacionados con '
  'PROGRAMACIÓN FUNCIONAL, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Programación',
  'IS1001',
  'PROGRAMACIÓN I',
  'Asignatura del área de Programación. Aborda los fundamentos y conceptos relacionados con '
  'PROGRAMACIÓN I, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Programación',
  'IS1003',
  'PROGRAMACIÓN II',
  'Asignatura del área de Programación. Aborda los fundamentos y conceptos relacionados con '
  'PROGRAMACIÓN II, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Programación',
  'IS1007',
  'PROGRAMACIÓN III',
  'Asignatura del área de Programación. Aborda los fundamentos y conceptos relacionados con '
  'PROGRAMACIÓN III, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Programación y redes',
  'IS1014',
  'PROGRAMACIÓN LÓGICA',
  'Asignatura del área de Programación y redes. Aborda los fundamentos y conceptos relacionados '
  'con PROGRAMACIÓN LÓGICA, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencias de datos e inteligencia artificial',
  'PA2001',
  'PROYECTO AVANZADO DE AI',
  'Asignatura del área de Ciencias de datos e inteligencia artificial. Aborda los fundamentos y '
  'conceptos relacionados con PROYECTO AVANZADO DE AI, y su aplicación en la formación académica y '
  'profesional.',
  4,
  True),
 ('Materias complementarias',
  'PP3012',
  'PROYECTO DE GRADO',
  'Asignatura del área de Materias complementarias. Aborda los fundamentos y conceptos '
  'relacionados con PROYECTO DE GRADO, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Programación y redes',
  'PA2002',
  'PROYECTO DE IA LÓGICA',
  'Asignatura del área de Programación y redes. Aborda los fundamentos y conceptos relacionados '
  'con PROYECTO DE IA LÓGICA, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ingeniería de software',
  'IS2006',
  'PROYECTO DE INGENIERÍA DE SOFTWARE',
  'Asignatura del área de Ingeniería de software. Aborda los fundamentos y conceptos relacionados '
  'con PROYECTO DE INGENIERÍA DE SOFTWARE, y su aplicación en la formación académica y '
  'profesional.',
  4,
  True),
 ('Internet de las cosas',
  'PT2001',
  'PROYECTO DE IOT',
  'Asignatura del área de Internet de las cosas. Aborda los fundamentos y conceptos relacionados '
  'con PROYECTO DE IOT, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Programación y redes',
  'PT2002',
  'PROYECTO DE SIMULACIÓN',
  'Asignatura del área de Programación y redes. Aborda los fundamentos y conceptos relacionados '
  'con PROYECTO DE SIMULACIÓN, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencia informática',
  'IE3011',
  'ROBÓTICA',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'ROBÓTICA, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Investigación y modalidad de graduación',
  'PP3001',
  'SEMINARIO DE GRADO',
  'Asignatura del área de Investigación y modalidad de graduación. Aborda los fundamentos y '
  'conceptos relacionados con SEMINARIO DE GRADO, y su aplicación en la formación académica y '
  'profesional.',
  12,
  True),
 ('Redes y sistemas operativos',
  'IS3004',
  'SISTEMAS DISTRIBUIDOS',
  'Asignatura del área de Redes y sistemas operativos. Aborda los fundamentos y conceptos '
  'relacionados con SISTEMAS DISTRIBUIDOS, y su aplicación en la formación académica y '
  'profesional.',
  4,
  True),
 ('Internet de las cosas',
  'IT3008',
  'SISTEMAS EMBEBIDOS',
  'Asignatura del área de Internet de las cosas. Aborda los fundamentos y conceptos relacionados '
  'con SISTEMAS EMBEBIDOS, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencia informática',
  'IS1005',
  'SISTEMAS LÓGICOS',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'SISTEMAS LÓGICOS, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Redes y sistemas operativos',
  'IS1013',
  'SISTEMAS OPERATIVOS I',
  'Asignatura del área de Redes y sistemas operativos. Aborda los fundamentos y conceptos '
  'relacionados con SISTEMAS OPERATIVOS I, y su aplicación en la formación académica y '
  'profesional.',
  4,
  True),
 ('Idiomas',
  'EG1020',
  'TÉCNICAS DE COMUNICACIÓN ESCRITA',
  'Asignatura del área de Idiomas. Aborda los fundamentos y conceptos relacionados con TÉCNICAS DE '
  'COMUNICACIÓN ESCRITA, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Redes y sistemas operativos',
  'IS2004',
  'TELEINFORMÁTICA',
  'Asignatura del área de Redes y sistemas operativos. Aborda los fundamentos y conceptos '
  'relacionados con TELEINFORMÁTICA, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ciencias exactas',
  'MA1027',
  'TEORÍA ESTADÍSTICA I',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'TEORÍA ESTADÍSTICA I, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Ciencias exactas',
  'MA1028',
  'TEORÍA ESTADÍSTICA II',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'TEORÍA ESTADÍSTICA II, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Ciencias exactas',
  'MA1030',
  'TEORÍA ESTADÍSTICA III',
  'Asignatura del área de Ciencias exactas. Aborda los fundamentos y conceptos relacionados con '
  'TEORÍA ESTADÍSTICA III, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Ingeniería de software',
  'IS3009',
  'TÓPICOS SELECTOS EN INGENIERÍA DE SOFTWARE',
  'Asignatura del área de Ingeniería de software. Aborda los fundamentos y conceptos relacionados '
  'con TÓPICOS SELECTOS EN INGENIERÍA DE SOFTWARE, y su aplicación en la formación académica y '
  'profesional.',
  4,
  True),
 ('Ciencia informática',
  'IS3008',
  'TÓPICOS SELECTOS EN INTELIGENCIA ARTIFICIAL',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'TÓPICOS SELECTOS EN INTELIGENCIA ARTIFICIAL, y su aplicación en la formación académica y '
  'profesional.',
  4,
  True),
 ('Programación',
  'IS3007',
  'TÓPICOS SELECTOS EN TIC',
  'Asignatura del área de Programación. Aborda los fundamentos y conceptos relacionados con '
  'TÓPICOS SELECTOS EN TIC, y su aplicación en la formación académica y profesional.',
  4,
  True),
 ('Programación y redes',
  'IA1002',
  'USO DE HERRAMIENTAS EN IA',
  'Asignatura del área de Programación y redes. Aborda los fundamentos y conceptos relacionados '
  'con USO DE HERRAMIENTAS EN IA, y su aplicación en la formación académica y profesional.',
  3,
  True),
 ('Ciencia informática',
  'IS3015',
  'VISIÓN POR COMPUTADORA',
  'Asignatura del área de Ciencia informática. Aborda los fundamentos y conceptos relacionados con '
  'VISIÓN POR COMPUTADORA, y su aplicación en la formación académica y profesional.',
  4,
  True))


# Formato:
# (id_malla_existente, ((nro_semestre, (codigos_materia, ...)), ...))
# id_malla=1: Sistemas. id_malla=2: IA temporalmente.
CURRICULA_SEMESTERS = ((1,
  ((1, ('MA1003', 'MA1001', 'IS1001', 'IT1001', 'IS1002', 'EG1020', 'H1001')),
   (2, ('MA1005', 'MA1002', 'FI1001', 'IS1003', 'MA1009', 'IS1005', 'H1002')),
   (3, ('MA1004', 'FI1002', 'IS1006', 'IS1007', 'IS1008', 'IS1009', 'H1003')),
   (4, ('MA1007', 'IS1013', 'IS1010', 'IS1011', 'IS1012', 'H2006')),
   (5, ('IS2004', 'IS2001', 'IS2002', 'IS2003', 'EG1013', 'IP2006', 'IS2005')),
   (6, ('EL1001', 'IS2008', 'IS2006', 'IS2007', 'EG2024', 'EG2025', 'IS2009')),
   (7, ('EL1002', 'IS3004', 'IS3001', 'IS3002', 'IS3003', 'IS3005', 'PP2001')),
   (8, ('EL1003', 'EL1004', 'IS3006', 'IS3007', 'IS3008', 'IP3016', 'AD2008', 'PP3002')),
   (9, ('EL1005', 'IS3009', 'IE3011', 'PP3001')))),
 (2,
  ((1, ('MA1003', 'MA1001', 'IS1001', 'IA1001', 'IS1002', 'EG1020', 'H1001')),
   (2, ('MA1002', 'MA1027', 'FI1001', 'IS1003', 'IA1002', 'IS1005', 'H1002')),
   (3, ('II2030', 'MA1004', 'MA1028', 'FI1002', 'IS1006', 'AG1003', 'H1003')),
   (4, ('II2031', 'MA1007', 'MA1030', 'IE2001', 'MA1009', 'EG1013', 'H2006')),
   (5, ('PT2002', 'IE2004', 'BI1001', 'AG3002', 'IS1008', 'IS1014', 'EG2024', 'AD2008')),
   (6, ('IS1010', 'IT3002', 'IS3001', 'AG3004', 'IS1012', 'AG3005', 'EG2025', 'PP2001')),
   (7, ('EL1001', 'EL1002', 'EL1003', 'IT3004', 'IT3008', 'PN2001', 'PA2002', 'IP2006', 'PP3002')),
   (8, ('IS3015', 'EL1004', 'IE3011', 'PT2001', 'PA2001', 'AG2006', 'PP3012')),
   (9, ('PP3001',)))))


# Formato:
# (id_malla, semestre_destino, codigo_destino,
#  semestre_predecesor, codigo_predecesor)
# Se relacionan materias_malla, para permitir prerrequisitos distintos por carrera.
PREREQUISITES = ((1, 2, 'H1002', 1, 'H1001'),
 (1, 2, 'IS1005', 1, 'IS1002'),
 (1, 2, 'IS1003', 1, 'IS1001'),
 (1, 2, 'FI1001', 1, 'MA1001'),
 (1, 2, 'MA1005', 1, 'MA1001'),
 (1, 2, 'MA1002', 1, 'MA1003'),
 (1, 2, 'MA1002', 1, 'MA1001'),
 (1, 3, 'MA1004', 2, 'MA1002'),
 (1, 3, 'FI1002', 2, 'FI1001'),
 (1, 3, 'IS1006', 2, 'IS1003'),
 (1, 3, 'IS1007', 2, 'IS1003'),
 (1, 3, 'IS1008', 2, 'IS1003'),
 (1, 3, 'H1003', 2, 'H1002'),
 (1, 4, 'MA1007', 3, 'MA1004'),
 (1, 4, 'IS1010', 3, 'IS1006'),
 (1, 4, 'IS1011', 3, 'IS1008'),
 (1, 4, 'IS1012', 3, 'IS1008'),
 (1, 5, 'IS2001', 4, 'IS1010'),
 (1, 5, 'IS2002', 3, 'IS1007'),
 (1, 5, 'IP2006', 1, 'EG1020'),
 (1, 6, 'IS2008', 5, 'IS2004'),
 (1, 6, 'IS2007', 5, 'IS2002'),
 (1, 6, 'IS2006', 5, 'IS2001'),
 (1, 7, 'IS3004', 6, 'IS2008'),
 (1, 7, 'IS3002', 6, 'IS2007'),
 (1, 7, 'IS3001', 6, 'IS2006'),
 (1, 8, 'IS3008', 7, 'IS3003'),
 (1, 8, 'IS3006', 6, 'IS2006'),
 (1, 8, 'PP3002', 7, 'PP2001'),
 (1, 9, 'IS3009', 6, 'IS2006'),
 (1, 9, 'IE3011', 7, 'IS3003'),
 (2, 2, 'H1002', 1, 'H1001'),
 (2, 2, 'IS1005', 1, 'IS1002'),
 (2, 2, 'IS1003', 1, 'IS1001'),
 (2, 2, 'FI1001', 1, 'MA1001'),
 (2, 2, 'MA1002', 1, 'MA1003'),
 (2, 2, 'MA1002', 1, 'MA1001'),
 (2, 3, 'MA1004', 2, 'MA1002'),
 (2, 3, 'II2030', 1, 'MA1003'),
 (2, 3, 'MA1028', 2, 'MA1027'),
 (2, 4, 'MA1030', 3, 'MA1028'),
 (2, 4, 'H2006', 3, 'H1003'),
 (2, 4, 'MA1007', 3, 'MA1004'),
 (2, 4, 'IE2001', 3, 'FI1002'),
 (2, 4, 'II2031', 3, 'II2030'),
 (2, 5, 'IE2004', 4, 'IE2001'),
 (2, 7, 'IT3004', 6, 'IT3002'),
 (2, 8, 'IE3011', 7, 'IT3004'),
 (2, 7, 'IT3008', 6, 'IT3002'),
 (2, 7, 'IT3008', 6, 'IS3001'),
 (2, 3, 'AG1003', 1, 'IA1001'),
 (2, 8, 'AG2006', 3, 'AG1003'),
 (2, 6, 'AG3004', 5, 'AG3002'),
 (2, 5, 'AG3002', 2, 'IS1003'),
 (2, 5, 'BI1001', 3, 'AG1003'),
 (2, 6, 'AG3005', 5, 'AG3002'))


# Formato: (nombre_periodo, fecha_inicio ISO, fecha_fin ISO)
PERIODS = (('PRIMERO2025', '2025-02-03', '2025-06-30'),
 ('SEGUNDO2025', '2025-07-14', '2025-12-12'),
 ('PRIMERO2026', '2026-02-02', '2026-06-30'),
 ('SEGUNDO2026', '2026-07-13', '2026-12-11'))


class DryRunRollback(Exception):
    """Se usa para revertir intencionalmente una ejecución de prueba."""


class Command(BaseCommand):
    help = (
        "Precarga áreas, materias, semestres, materia-malla, "
        "prerrequisitos y periodos académicos de SKRIMAL."
    )

    def add_arguments(self, parser):
        parser.add_argument(
            "--dry-run",
            action="store_true",
            help="Simula la carga y revierte los cambios al finalizar.",
        )

    def handle(self, *args, **options):
        if options["dry_run"]:
            try:
                with transaction.atomic():
                    counts = self.load_academic_data()
                    raise DryRunRollback()
            except DryRunRollback:
                self.stdout.write(self.style.SUCCESS(
                    "DRY RUN correcto: los datos y relaciones se validaron; "
                    "todos los cambios fueron revertidos."
                ))
                self.print_counts(counts)
            return

        with transaction.atomic():
            counts = self.load_academic_data()

        self.stdout.write(self.style.SUCCESS("Precarga académica completada."))
        self.print_counts(counts)

    def load_academic_data(self):
        counts = {
            "areas_nuevas": 0,
            "materias_nuevas": 0,
            "descripciones_completadas": 0,
            "periodos_nuevos": 0,
            "semestres_nuevos": 0,
            "materia_malla_nuevas": 0,
            "prerrequisitos_nuevos": 0,
        }

        # Las mallas ya deben existir. No se crean ni se modifican aquí.
        curriculums = {}
        for curriculum_id in (1, 2):
            curriculum = Curriculum.objects.filter(pk=curriculum_id).first()
            if curriculum is None:
                raise CommandError(
                    f"No existe malla_curricular.id_malla={curriculum_id}. "
                    "Verifica las mallas antes de ejecutar el seed."
                )
            curriculums[curriculum_id] = curriculum

        self.stdout.write(self.style.WARNING(
            "Se utilizará id_malla=1 para Sistemas e id_malla=2 para IA (temporal) "
        ))

        # 1. Áreas académicas.
        areas = {}
        for name, is_active in AREAS:
            area, created = AcademicArea.objects.get_or_create(
                name=name,
                defaults={"is_active": is_active},
            )
            counts["areas_nuevas"] += int(created)
            areas[name] = area

        # 2. Materias del catálogo único.
        courses = {}
        for area_name, code, name, description, credits, is_active in COURSES:
            area = areas[area_name]
            course = Course.objects.filter(code=code).first()

            if course is None:
                course = Course.objects.create(
                    academic_area=area,
                    code=code,
                    name=name,
                    description=description or None,
                    credits=credits,
                    is_active=is_active,
                )
                counts["materias_nuevas"] += 1
            else:
                if (
                    course.name != name
                    or course.credits != credits
                    or course.academic_area_id != area.pk
                ):
                    raise CommandError(
                        f"La materia {code} ya existe con nombre, créditos "
                        "o área diferentes. No se sobrescribieron sus datos."
                    )

                if not course.description and description:
                    course.description = description
                    course.save(update_fields=["description"])
                    counts["descripciones_completadas"] += 1

            courses[code] = course

        # 3. Periodos académicos.
        for name, start_text, end_text in PERIODS:
            start_date = date.fromisoformat(start_text)
            end_date = date.fromisoformat(end_text)

            period, created = AcademicPeriod.objects.get_or_create(
                name=name,
                defaults={
                    "start_date": start_date,
                    "end_date": end_date,
                },
            )

            if not created and (
                period.start_date != start_date or period.end_date != end_date
            ):
                raise CommandError(
                    f"El periodo {name} ya existe con fechas diferentes. "
                    "No se modificó el periodo existente."
                )

            counts["periodos_nuevos"] += int(created)

        # 4. Semestres curriculares y 5. Materias pertenecientes a cada semestre.
        curriculum_courses = {}

        for curriculum_id, semesters in CURRICULA_SEMESTERS:
            curriculum = curriculums[curriculum_id]

            for semester_number, course_codes in semesters:
                semester, created = CurriculumSemester.objects.get_or_create(
                    curriculum=curriculum,
                    number=semester_number,
                )
                counts["semestres_nuevos"] += int(created)

                for code in course_codes:
                    if code not in courses:
                        raise CommandError(
                            f"El código de materia {code} no está definido en COURSES."
                        )

                    relation, created = CurriculumCourse.objects.get_or_create(
                        course=courses[code],
                        semester=semester,
                    )
                    counts["materia_malla_nuevas"] += int(created)
                    curriculum_courses[(curriculum_id, semester_number, code)] = relation

        # 6. Prerrequisitos asociados a materia_malla.
        for (
            curriculum_id,
            target_semester,
            target_code,
            predecessor_semester,
            predecessor_code,
        ) in PREREQUISITES:
            target_key = (curriculum_id, target_semester, target_code)
            predecessor_key = (curriculum_id, predecessor_semester, predecessor_code)

            if target_key not in curriculum_courses:
                raise CommandError(
                    f"No se encontró la materia destino del prerrequisito: {target_key}"
                )
            if predecessor_key not in curriculum_courses:
                raise CommandError(
                    f"No se encontró la materia predecesora: {predecessor_key}"
                )

            _, created = Prerequisite.objects.get_or_create(
                curriculum_course=curriculum_courses[target_key],
                predecessor=curriculum_courses[predecessor_key],
            )
            counts["prerrequisitos_nuevos"] += int(created)

        return counts

    def print_counts(self, counts):
        for label, amount in counts.items():
            self.stdout.write(f"  {label}: {amount}")
