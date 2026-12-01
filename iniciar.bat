@echo off
rem Iniciador do Nuwell (Windows): instala, compila e abre o editor, tudo sozinho.
rem   iniciar.bat                 primeira vez: instala e compila; depois so abre
rem   iniciar.bat --reconstruir   recompila (use depois de atualizar o codigo)
rem Precisa do Node.js 24 ou superior: https://nodejs.org
cd /d "%~dp0"
if "%PORT%"=="" set PORT=5190

where node >nul 2>nul
if errorlevel 1 (
  echo O Nuwell precisa do Node.js 24 ou superior. Instale em https://nodejs.org e rode este arquivo de novo.
  pause
  exit /b 1
)
for /f %%v in ('node -p "process.versions.node.split('.')[0]"') do set VERSAO=%%v
if %VERSAO% LSS 24 (
  echo Seu Node.js e antigo; o Nuwell precisa do 24 ou superior. Atualize em https://nodejs.org.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Instalando dependencias, so na primeira vez...
  call npm ci || (pause & exit /b 1)
)
if "%1"=="--reconstruir" goto compilar
if not exist dist\index.html goto compilar
goto servir
:compilar
echo Compilando o editor...
call npm run build || (pause & exit /b 1)
:servir
echo Nuwell em http://127.0.0.1:%PORT%/  (feche esta janela para parar). Seus projetos ficam na pasta projetos\.
start "" "http://127.0.0.1:%PORT%/"
call npm run serve:local
