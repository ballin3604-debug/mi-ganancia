using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Printing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

namespace MiGanancia.PrintAgent
{
    internal static class Program
    {
        private const string MutexName = "MiGananciaPrintAgent_SingleInstance";

        [STAThread]
        private static void Main(string[] args)
        {
            bool silent = false;
            bool noRegister = false;
            if (args != null)
            {
                foreach (string arg in args)
                {
                    if (string.Equals(arg, "--silent", StringComparison.OrdinalIgnoreCase) ||
                        (arg != null && arg.StartsWith("miganancia-print:", StringComparison.OrdinalIgnoreCase)))
                    {
                        silent = true;
                    }
                    else if (string.Equals(arg, "--no-register", StringComparison.OrdinalIgnoreCase))
                    {
                        noRegister = true;
                    }
                }
            }

            bool createdNew;
            using (Mutex mutex = new Mutex(true, MutexName, out createdNew))
            {
                if (!createdNew)
                {
                    return;
                }

                if (!noRegister)
                {
                    WindowsIntegration.EnsureRegistered();
                }

                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.ThreadException += delegate(object sender, ThreadExceptionEventArgs e)
                {
                    Log.Write("Error de interfaz: " + e.Exception);
                };
                AppDomain.CurrentDomain.UnhandledException += delegate(object sender, UnhandledExceptionEventArgs e)
                {
                    Log.Write("Error fatal: " + e.ExceptionObject);
                };

                try
                {
                    using (AgentContext context = new AgentContext(silent))
                    {
                        Application.Run(context);
                    }
                }
                catch (Exception ex)
                {
                    Log.Write("No se pudo iniciar el agente: " + ex);
                    if (!silent)
                    {
                        MessageBox.Show(
                            "No se pudo iniciar el agente de impresión.\n\n" + ex.Message +
                            "\n\nRevisá el archivo print-agent.log en la carpeta del programa.",
                            "Mi Ganancia · Impresión",
                            MessageBoxButtons.OK,
                            MessageBoxIcon.Error);
                    }
                }
            }
        }
    }

    internal static class WindowsIntegration
    {
        public static void EnsureRegistered()
        {
            try
            {
                string exePath = Application.ExecutablePath;
                if (string.IsNullOrEmpty(exePath) || !File.Exists(exePath))
                {
                    return;
                }

                string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                string installDir = Path.Combine(localAppData, "MiGananciaPrintAgent");
                bool isInstalledLocation = exePath.StartsWith(installDir, StringComparison.OrdinalIgnoreCase);
                if (!isInstalledLocation)
                {
                    return;
                }

                using (RegistryKey runKey = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"))
                {
                    if (runKey != null)
                    {
                        runKey.SetValue("MiGananciaPrintAgent", "\"" + exePath + "\" --silent");
                    }
                }

                using (RegistryKey protoKey = Registry.CurrentUser.CreateSubKey(@"Software\Classes\miganancia-print"))
                {
                    if (protoKey != null)
                    {
                        protoKey.SetValue("", "URL:Mi Ganancia Print Agent");
                        protoKey.SetValue("URL Protocol", "");
                        using (RegistryKey iconKey = protoKey.CreateSubKey("DefaultIcon"))
                        {
                            if (iconKey != null)
                            {
                                iconKey.SetValue("", "\"" + exePath + "\",0");
                            }
                        }
                        using (RegistryKey cmdKey = protoKey.CreateSubKey(@"shell\open\command"))
                        {
                            if (cmdKey != null)
                            {
                                cmdKey.SetValue("", "\"" + exePath + "\" \"%1\"");
                            }
                        }
                    }
                }
            }
            catch (Exception ex)
            {
                Log.Write("No se pudo actualizar el registro de inicio/protocolo: " + ex.Message);
            }
        }
    }

    internal sealed class AgentConfig
    {
        public int port { get; set; }
        public string[] allowedOrigins { get; set; }

        public AgentConfig()
        {
            port = 17800;
            allowedOrigins = new string[]
            {
                "https://tugananciaa.web.app",
                "https://tugananciaa.firebaseapp.com",
                "http://localhost:5173",
                "http://127.0.0.1:5173"
            };
        }

        public static AgentConfig Load()
        {
            string path = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "print-agent.json");
            AgentConfig config = new AgentConfig();
            try
            {
                if (!File.Exists(path))
                {
                    config.Save(path);
                    return config;
                }

                string json = File.ReadAllText(path, Encoding.UTF8);
                JavaScriptSerializer serializer = new JavaScriptSerializer();
                AgentConfig loaded = serializer.Deserialize<AgentConfig>(json);
                if (loaded != null)
                {
                    if (loaded.port > 0 && loaded.port <= 65535)
                    {
                        config.port = loaded.port;
                    }
                    if (loaded.allowedOrigins != null && loaded.allowedOrigins.Length > 0)
                    {
                        config.allowedOrigins = loaded.allowedOrigins;
                    }
                }
            }
            catch (Exception ex)
            {
                Log.Write("No se pudo leer print-agent.json: " + ex.Message);
            }
            return config;
        }

        public void Save(string path)
        {
            try
            {
                JavaScriptSerializer serializer = new JavaScriptSerializer();
                File.WriteAllText(path, serializer.Serialize(this), new UTF8Encoding(false));
            }
            catch (Exception ex)
            {
                Log.Write("No se pudo crear print-agent.json: " + ex.Message);
            }
        }
    }

    internal sealed class AgentContext : ApplicationContext
    {
        private readonly AgentConfig config;
        private readonly AgentServer server;
        private NotifyIcon tray;

        public AgentContext(bool silent)
        {
            config = AgentConfig.Load();
            server = new AgentServer(config);
            server.Start();

            SystemEvents.PowerModeChanged += OnPowerModeChanged;

            tray = new NotifyIcon();
            tray.Icon = SystemIcons.Application;
            tray.Text = "Mi Ganancia · Impresión";
            tray.Visible = true;
            tray.DoubleClick += delegate { ShowStatus(); };

            ContextMenuStrip menu = new ContextMenuStrip();
            ToolStripMenuItem status = new ToolStripMenuItem("Puerto " + config.port + " · activo");
            status.Enabled = false;
            menu.Items.Add(status);
            menu.Items.Add(new ToolStripSeparator());

            ToolStripMenuItem restart = new ToolStripMenuItem("Reiniciar servicio");
            restart.Click += delegate { RestartService(); };
            menu.Items.Add(restart);

            ToolStripMenuItem openPanel = new ToolStripMenuItem("Abrir panel de estado");
            openPanel.Click += delegate { OpenUrl("http://127.0.0.1:" + config.port + "/"); };
            menu.Items.Add(openPanel);

            ToolStripMenuItem openFolder = new ToolStripMenuItem("Abrir carpeta del agente");
            openFolder.Click += delegate { OpenFolder(AppDomain.CurrentDomain.BaseDirectory); };
            menu.Items.Add(openFolder);

            ToolStripMenuItem openLog = new ToolStripMenuItem("Ver registro");
            openLog.Click += delegate { OpenFile(Log.FilePath); };
            menu.Items.Add(openLog);

            menu.Items.Add(new ToolStripSeparator());
            ToolStripMenuItem exit = new ToolStripMenuItem("Salir");
            exit.Click += delegate { ExitThread(); };
            menu.Items.Add(exit);

            tray.ContextMenuStrip = menu;
            if (!silent)
            {
                tray.ShowBalloonTip(3500, "Mi Ganancia · Impresión",
                    "Agente listo en el puerto " + config.port + ".", ToolTipIcon.Info);
            }
        }

        private void OnPowerModeChanged(object sender, PowerModeChangedEventArgs e)
        {
            if (e.Mode != PowerModes.Resume)
            {
                return;
            }
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    Thread.Sleep(1500);
                    Log.Write("Equipo reanudado desde suspensión: reiniciando escucha.");
                    server.Restart();
                }
                catch (Exception ex)
                {
                    Log.Write("No se pudo reiniciar tras suspensión: " + ex.Message);
                }
            });
        }

        private void RestartService()
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                try
                {
                    server.Restart();
                    if (tray != null)
                    {
                        tray.ShowBalloonTip(3000, "Mi Ganancia · Impresión",
                            "Servicio reiniciado en el puerto " + config.port + ".", ToolTipIcon.Info);
                    }
                }
                catch (Exception ex)
                {
                    Log.Write("No se pudo reiniciar el servicio: " + ex.Message);
                    if (tray != null)
                    {
                        tray.ShowBalloonTip(4000, "Mi Ganancia · Impresión",
                            "Error al reiniciar: " + ex.Message, ToolTipIcon.Error);
                    }
                }
            });
        }

        private void ShowStatus()
        {
            int count = AgentServer.GetPrinterCount();
            tray.ShowBalloonTip(4000, "Mi Ganancia · Impresión",
                "Activo en 127.0.0.1:" + config.port + " · " + count + " impresora(s) instalada(s).",
                ToolTipIcon.Info);
        }

        private static void OpenUrl(string url)
        {
            try { System.Diagnostics.Process.Start(url); }
            catch (Exception ex) { Log.Write("No se pudo abrir el navegador: " + ex.Message); }
        }

        private static void OpenFolder(string folder)
        {
            try { System.Diagnostics.Process.Start("explorer.exe", "\"" + folder + "\""); }
            catch (Exception ex) { Log.Write("No se pudo abrir la carpeta: " + ex.Message); }
        }

        private static void OpenFile(string file)
        {
            try
            {
                if (File.Exists(file))
                {
                    System.Diagnostics.Process.Start("notepad.exe", "\"" + file + "\"");
                }
            }
            catch (Exception ex)
            {
                Log.Write("No se pudo abrir el registro: " + ex.Message);
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                try { SystemEvents.PowerModeChanged -= OnPowerModeChanged; }
                catch { }
                if (tray != null)
                {
                    tray.Visible = false;
                    tray.Dispose();
                    tray = null;
                }
                if (server != null)
                {
                    server.Stop();
                }
            }
            base.Dispose(disposing);
        }
    }

    internal sealed class AgentServer
    {
        private const int MaxBodyBytes = 8 * 1024 * 1024;
        private const int MaxHeaderBytes = 32 * 1024;
        private const int SamePrinterCutDelayMs = 600;
        private static readonly Encoding Cp850 = GetCp850();
        private static readonly object PrintGate = new object();

        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool GetDefaultPrinter(StringBuilder pszBuffer, ref int pcchBuffer);

        private readonly AgentConfig config;
        private readonly DateTime startedAt;
        private readonly object listenerGate = new object();
        private TcpListener listener;
        private TcpListener ipv6Listener;
        private Thread thread;
        private Thread ipv6Thread;
        private volatile bool running;

        public AgentServer(AgentConfig config)
        {
            this.config = config;
            this.startedAt = DateTime.Now;
        }

        public void Start()
        {
            lock (listenerGate)
            {
                StartListenersInternal();
            }
        }

        public void Restart()
        {
            lock (listenerGate)
            {
                StopListenersInternal();
                Thread.Sleep(250);
                StartListenersInternal();
            }
        }

        private void StartListenersInternal()
        {
            Exception lastError = null;
            TcpListener boundV4 = null;
            for (int attempt = 0; attempt < 5; attempt++)
            {
                try
                {
                    TcpListener candidate = new TcpListener(IPAddress.Loopback, config.port);
                    candidate.Server.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true);
                    candidate.Start();
                    boundV4 = candidate;
                    break;
                }
                catch (Exception ex)
                {
                    lastError = ex;
                    Thread.Sleep(500);
                }
            }

            if (boundV4 == null)
            {
                throw new InvalidOperationException(
                    "No se pudo abrir el puerto " + config.port +
                    ". Puede que otra copia del agente ya esté abierta o el puerto esté ocupado.", lastError);
            }

            listener = boundV4;
            running = true;
            thread = new Thread(delegate() { AcceptLoop(boundV4, false); });
            thread.IsBackground = true;
            thread.Name = "MiGananciaPrintAgentV4";
            thread.Start();

            try
            {
                TcpListener boundV6 = new TcpListener(IPAddress.IPv6Loopback, config.port);
                boundV6.Server.SetSocketOption(SocketOptionLevel.Socket, SocketOptionName.ReuseAddress, true);
                boundV6.Start();
                ipv6Listener = boundV6;
                ipv6Thread = new Thread(delegate() { AcceptLoop(boundV6, true); });
                ipv6Thread.IsBackground = true;
                ipv6Thread.Name = "MiGananciaPrintAgentV6";
                ipv6Thread.Start();
            }
            catch
            {
                ipv6Listener = null;
            }

            Log.Write("Agente iniciado en 127.0.0.1:" + config.port + (ipv6Listener != null ? " y [::1]:" + config.port : ""));
        }

        public void Stop()
        {
            lock (listenerGate)
            {
                StopListenersInternal();
            }
            Log.Write("Agente detenido.");
        }

        private void StopListenersInternal()
        {
            running = false;
            try
            {
                if (listener != null)
                {
                    listener.Stop();
                    listener = null;
                }
            }
            catch
            {
            }
            try
            {
                if (ipv6Listener != null)
                {
                    ipv6Listener.Stop();
                    ipv6Listener = null;
                }
            }
            catch
            {
            }
        }

        private void AcceptLoop(TcpListener activeListener, bool isIpv6)
        {
            int consecutiveErrors = 0;
            while (running)
            {
                try
                {
                    TcpClient client = activeListener.AcceptTcpClient();
                    consecutiveErrors = 0;
                    ThreadPool.QueueUserWorkItem(new WaitCallback(HandleClient), client);
                }
                catch (Exception ex)
                {
                    if (!running)
                    {
                        break;
                    }
                    consecutiveErrors++;
                    Log.Write("Error aceptando conexión" + (isIpv6 ? " (IPv6)" : "") + ": " + ex.Message);
                    if (consecutiveErrors >= 5)
                    {
                        if (!isIpv6)
                        {
                            Log.Write("Reintentando reiniciar escucha tras errores consecutivos.");
                            ThreadPool.QueueUserWorkItem(delegate
                            {
                                try
                                {
                                    Thread.Sleep(500);
                                    Restart();
                                }
                                catch (Exception restartEx)
                                {
                                    Log.Write("Error reiniciando escucha: " + restartEx.Message);
                                }
                            });
                        }
                        break;
                    }
                    Thread.Sleep(250);
                }
            }
        }

        private void HandleClient(object state)
        {
            TcpClient client = (TcpClient)state;
            string origin = null;
            string requestedHeaders = null;

            using (client)
            {
                NetworkStream stream = null;
                try
                {
                    client.NoDelay = true;
                    client.ReceiveTimeout = 15000;
                    client.SendTimeout = 15000;
                    stream = client.GetStream();

                    string headerText = ReadHeaders(stream);
                    if (headerText == null)
                    {
                        return;
                    }

                    string[] headerLines = headerText.Split(new string[] { "\r\n" }, StringSplitOptions.None);
                    string requestLine = headerLines[0];
                    string[] requestParts = requestLine.Split(' ');
                    if (requestParts.Length < 2)
                    {
                        WriteJson(stream, 400, "Bad Request", ErrorPayload("Solicitud HTTP inválida."), null, null);
                        return;
                    }

                    string method = requestParts[0].ToUpperInvariant();
                    string path = requestParts[1];
                    int queryIndex = path.IndexOf('?');
                    if (queryIndex >= 0)
                    {
                        path = path.Substring(0, queryIndex);
                    }

                    Dictionary<string, string> headers = ParseHeaders(headerLines);
                    if (headers.ContainsKey("origin"))
                    {
                        origin = headers["origin"];
                    }
                    if (headers.ContainsKey("access-control-request-headers"))
                    {
                        requestedHeaders = headers["access-control-request-headers"];
                    }

                    if (origin != null && !IsOriginAllowed(origin))
                    {
                        Log.Write("Origen rechazado: " + origin);
                        WriteJson(stream, 403, "Forbidden", ErrorPayload("Origen no autorizado."), null, null);
                        return;
                    }

                    if (method == "OPTIONS")
                    {
                        WriteEmpty(stream, 204, "No Content", origin, requestedHeaders);
                        return;
                    }

                    if (method == "GET" && (path == "/" || path == "/index.html"))
                    {
                        WriteHtml(stream, BuildStatusHtml(), origin, requestedHeaders);
                        return;
                    }

                    if (method == "GET" && path == "/health")
                    {
                        Dictionary<string, object> health = new Dictionary<string, object>();
                        health["ok"] = true;
                        health["app"] = "MiGananciaPrintAgent";
                        health["version"] = "1.1.0";
                        health["port"] = config.port;
                        health["machine"] = Environment.MachineName;
                        health["startedAt"] = startedAt.ToString("o");
                        health["printers"] = GetPrinterCount();
                        WriteJson(stream, 200, "OK", health, origin, requestedHeaders);
                        return;
                    }

                    if (method == "GET" && path == "/printers")
                    {
                        Dictionary<string, object> payload = new Dictionary<string, object>();
                        payload["ok"] = true;
                        payload["printers"] = GetPrinters();
                        WriteJson(stream, 200, "OK", payload, origin, requestedHeaders);
                        return;
                    }

                    if (method == "POST" && path == "/print")
                    {
                        HandlePrint(stream, headers, origin, requestedHeaders);
                        return;
                    }

                    WriteJson(stream, 404, "Not Found", ErrorPayload("Ruta no encontrada."), origin, requestedHeaders);
                }
                catch (IOException)
                {
                }
                catch (SocketException)
                {
                }
                catch (Exception ex)
                {
                    Log.Write("Error atendiendo solicitud: " + ex);
                    try
                    {
                        if (stream != null && stream.CanWrite)
                        {
                            WriteJson(stream, 500, "Internal Server Error",
                                ErrorPayload("Error interno del agente: " + ex.Message), origin, requestedHeaders);
                        }
                    }
                    catch
                    {
                    }
                }
            }
        }

        private void HandlePrint(NetworkStream stream, Dictionary<string, string> headers, string origin, string requestedHeaders)
        {
            int contentLength = 0;
            if (headers.ContainsKey("content-length"))
            {
                int.TryParse(headers["content-length"], out contentLength);
            }
            if (contentLength <= 0)
            {
                WriteJson(stream, 411, "Length Required", ErrorPayload("Falta el contenido del trabajo de impresión."), origin, requestedHeaders);
                return;
            }
            if (contentLength > MaxBodyBytes)
            {
                WriteJson(stream, 413, "Payload Too Large", ErrorPayload("El trabajo de impresión es demasiado grande."), origin, requestedHeaders);
                return;
            }
            if (headers.ContainsKey("transfer-encoding") &&
                headers["transfer-encoding"].IndexOf("chunked", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                WriteJson(stream, 411, "Length Required", ErrorPayload("Usá Content-Length en la solicitud."), origin, requestedHeaders);
                return;
            }

            byte[] body = ReadExact(stream, contentLength);
            if (body == null)
            {
                WriteJson(stream, 400, "Bad Request", ErrorPayload("No se pudo leer el cuerpo de la solicitud."), origin, requestedHeaders);
                return;
            }

            PrintRequest request;
            try
            {
                JavaScriptSerializer serializer = new JavaScriptSerializer();
                serializer.MaxJsonLength = MaxBodyBytes;
                request = serializer.Deserialize<PrintRequest>(Encoding.UTF8.GetString(body));
            }
            catch (Exception ex)
            {
                WriteJson(stream, 400, "Bad Request", ErrorPayload("JSON inválido: " + ex.Message), origin, requestedHeaders);
                return;
            }

            if (request == null || request.jobs == null || request.jobs.Count == 0)
            {
                WriteJson(stream, 400, "Bad Request", ErrorPayload("No se recibió ningún trabajo de impresión."), origin, requestedHeaders);
                return;
            }
            if (request.jobs.Count > 8)
            {
                WriteJson(stream, 400, "Bad Request", ErrorPayload("Máximo 8 trabajos por solicitud."), origin, requestedHeaders);
                return;
            }

            List<Dictionary<string, object>> results = new List<Dictionary<string, object>>();
            bool allOk = true;

            lock (PrintGate)
            {
                string previousPrinter = null;
                foreach (PrintJob job in request.jobs)
                {
                    Dictionary<string, object> result = new Dictionary<string, object>();
                    result["printer"] = job.printer;
                    try
                    {
                        string printerName = ResolvePrinter(job.printer);
                        if (printerName == null)
                        {
                            throw new Exception("No se encontró la impresora \"" + (job.printer ?? "") + "\" en Windows.");
                        }

                        if (!request.dryRun && previousPrinter != null &&
                            string.Equals(previousPrinter, printerName, StringComparison.OrdinalIgnoreCase))
                        {
                            Thread.Sleep(SamePrinterCutDelayMs);
                        }

                        int paperWidth = job.paperWidth == 80 ? 80 : 58;
                        int columns = job.chars > 0 ? job.chars : (paperWidth == 80 ? 48 : 32);
                        string mode = string.IsNullOrEmpty(job.mode) ? "raw" : job.mode.ToLowerInvariant();

                        if (mode == "driver")
                        {
                            DriverPrinter.Print(job, printerName, paperWidth, request.dryRun);
                            result["mode"] = "driver";
                        }
                        else
                        {
                            byte[] data = TicketRenderer.BuildRaw(job, paperWidth, columns);
                            if (!request.dryRun)
                            {
                                RawPrinter.Send(printerName, data, "Mi Ganancia · Ticket");
                            }
                            result["mode"] = "raw";
                            result["bytes"] = data.Length;
                        }

                        previousPrinter = printerName;
                        result["ok"] = true;
                        result["printer"] = printerName;
                        result["dryRun"] = request.dryRun;
                        Log.Write("Trabajo " + (request.dryRun ? "simulado" : "enviado") + ": " + printerName + " (" + mode + ").");
                    }
                    catch (Exception ex)
                    {
                        allOk = false;
                        result["ok"] = false;
                        result["error"] = ex.Message;
                        Log.Write("Error de impresión en \"" + job.printer + "\": " + ex.Message);
                    }
                    results.Add(result);
                }
            }

            Dictionary<string, object> response = new Dictionary<string, object>();
            response["ok"] = allOk;
            response["dryRun"] = request.dryRun;
            response["results"] = results;
            WriteJson(stream, 200, "OK", response, origin, requestedHeaders);
        }

        private static string ReadHeaders(NetworkStream stream)
        {
            MemoryStream buffer = new MemoryStream();
            int matched = 0;
            while (buffer.Length < MaxHeaderBytes)
            {
                int value = stream.ReadByte();
                if (value < 0)
                {
                    return null;
                }
                buffer.WriteByte((byte)value);

                if ((matched == 0 && value == '\r') ||
                    (matched == 1 && value == '\n') ||
                    (matched == 2 && value == '\r') ||
                    (matched == 3 && value == '\n'))
                {
                    matched++;
                }
                else
                {
                    matched = value == '\r' ? 1 : 0;
                }

                if (matched == 4)
                {
                    return Encoding.UTF8.GetString(buffer.ToArray());
                }
            }
            return null;
        }

        private static byte[] ReadExact(NetworkStream stream, int length)
        {
            byte[] buffer = new byte[length];
            int offset = 0;
            while (offset < length)
            {
                int read = stream.Read(buffer, offset, length - offset);
                if (read <= 0)
                {
                    return null;
                }
                offset += read;
            }
            return buffer;
        }

        private static Dictionary<string, string> ParseHeaders(string[] lines)
        {
            Dictionary<string, string> headers = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            for (int i = 1; i < lines.Length; i++)
            {
                string line = lines[i];
                if (string.IsNullOrEmpty(line))
                {
                    continue;
                }
                int colon = line.IndexOf(':');
                if (colon <= 0)
                {
                    continue;
                }
                string key = line.Substring(0, colon).Trim();
                string value = line.Substring(colon + 1).Trim();
                headers[key] = value;
            }
            return headers;
        }

        private bool IsOriginAllowed(string origin)
        {
            if (string.IsNullOrEmpty(origin))
            {
                return false;
            }

            Uri uri;
            if (!Uri.TryCreate(origin, UriKind.Absolute, out uri))
            {
                return false;
            }

            if (string.Equals(uri.Host, "localhost", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(uri.Host, "127.0.0.1", StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }

            if (config.allowedOrigins == null)
            {
                return false;
            }

            string normalized = origin.TrimEnd('/');
            foreach (string allowed in config.allowedOrigins)
            {
                if (allowed != null &&
                    string.Equals(normalized, allowed.TrimEnd('/'), StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }
            return false;
        }

        private void WriteJson(NetworkStream stream, int status, string reason, object payload, string origin, string requestedHeaders)
        {
            JavaScriptSerializer serializer = new JavaScriptSerializer();
            serializer.MaxJsonLength = MaxBodyBytes;
            byte[] body = Encoding.UTF8.GetBytes(serializer.Serialize(payload));
            WriteResponse(stream, status, reason, "application/json; charset=utf-8", body, origin, requestedHeaders);
        }

        private void WriteHtml(NetworkStream stream, string html, string origin, string requestedHeaders)
        {
            byte[] body = Encoding.UTF8.GetBytes(html);
            WriteResponse(stream, 200, "OK", "text/html; charset=utf-8", body, origin, requestedHeaders);
        }

        private void WriteEmpty(NetworkStream stream, int status, string reason, string origin, string requestedHeaders)
        {
            WriteResponse(stream, status, reason, "text/plain; charset=utf-8", new byte[0], origin, requestedHeaders);
        }

        private void WriteResponse(NetworkStream stream, int status, string reason, string contentType,
            byte[] body, string origin, string requestedHeaders)
        {
            StringBuilder head = new StringBuilder();
            head.Append("HTTP/1.1 ").Append(status).Append(' ').Append(reason).Append("\r\n");
            head.Append("Content-Type: ").Append(contentType).Append("\r\n");
            head.Append("Content-Length: ").Append(body.Length).Append("\r\n");
            head.Append("Cache-Control: no-store\r\n");
            head.Append("X-Content-Type-Options: nosniff\r\n");
            head.Append("Connection: close\r\n");

            if (!string.IsNullOrEmpty(origin))
            {
                string allowHeaders = string.IsNullOrEmpty(requestedHeaders) ? "Content-Type, Accept" : requestedHeaders;
                head.Append("Access-Control-Allow-Origin: ").Append(origin).Append("\r\n");
                head.Append("Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n");
                head.Append("Access-Control-Allow-Headers: ").Append(allowHeaders).Append("\r\n");
                head.Append("Access-Control-Allow-Private-Network: true\r\n");
                head.Append("Access-Control-Max-Age: 600\r\n");
                head.Append("Vary: Origin\r\n");
            }

            head.Append("\r\n");
            byte[] headBytes = Encoding.ASCII.GetBytes(head.ToString());
            stream.Write(headBytes, 0, headBytes.Length);
            if (body.Length > 0)
            {
                stream.Write(body, 0, body.Length);
            }
            stream.Flush();
        }

        private static Dictionary<string, object> ErrorPayload(string message)
        {
            Dictionary<string, object> payload = new Dictionary<string, object>();
            payload["ok"] = false;
            payload["error"] = message;
            return payload;
        }

        private static string GetDefaultPrinterName()
        {
            try
            {
                int size = 0;
                GetDefaultPrinter(null, ref size);
                if (size <= 0)
                {
                    return null;
                }
                StringBuilder buffer = new StringBuilder(size);
                if (GetDefaultPrinter(buffer, ref size))
                {
                    return buffer.ToString();
                }
            }
            catch
            {
            }
            return null;
        }

        public static int GetPrinterCount()
        {
            try
            {
                return PrinterSettings.InstalledPrinters.Count;
            }
            catch
            {
                return 0;
            }
        }

        public static List<Dictionary<string, object>> GetPrinters()
        {
            List<Dictionary<string, object>> printers = new List<Dictionary<string, object>>();
            try
            {
                string defaultPrinter = GetDefaultPrinterName();
                foreach (string name in PrinterSettings.InstalledPrinters)
                {
                    bool isDefault = !string.IsNullOrEmpty(defaultPrinter) &&
                        string.Equals(name, defaultPrinter, StringComparison.OrdinalIgnoreCase);

                    Dictionary<string, object> item = new Dictionary<string, object>();
                    item["name"] = name;
                    item["default"] = isDefault;
                    item["valid"] = true;
                    printers.Add(item);
                }
            }
            catch (Exception ex)
            {
                Log.Write("No se pudieron listar las impresoras: " + ex.Message);
            }

            printers.Sort(delegate(Dictionary<string, object> a, Dictionary<string, object> b)
            {
                return string.Compare(Convert.ToString(a["name"]), Convert.ToString(b["name"]), StringComparison.OrdinalIgnoreCase);
            });
            return printers;
        }

        private static string ResolvePrinter(string requested)
        {
            if (string.IsNullOrEmpty(requested))
            {
                return null;
            }
            foreach (string name in PrinterSettings.InstalledPrinters)
            {
                if (string.Equals(name, requested, StringComparison.OrdinalIgnoreCase))
                {
                    return name;
                }
            }
            return null;
        }

        private static Encoding GetCp850()
        {
            try
            {
                return Encoding.GetEncoding(850);
            }
            catch
            {
                return Encoding.Default;
            }
        }

        private string BuildStatusHtml()
        {
            StringBuilder html = new StringBuilder();
            html.Append("<!DOCTYPE html><html lang=\"es\"><head><meta charset=\"utf-8\">");
            html.Append("<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">");
            html.Append("<title>Mi Ganancia · Agente de impresión</title>");
            html.Append("<style>body{font-family:-apple-system,Segoe UI,Arial,sans-serif;max-width:680px;margin:40px auto;padding:0 20px;color:#111}");
            html.Append("h1{font-size:24px}code{background:#f1f5f9;padding:2px 6px;border-radius:6px}");
            html.Append("li{margin:6px 0}.ok{color:#087f70;font-weight:700}.box{background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:16px;margin:20px 0}</style></head><body>");
            html.Append("<h1>Mi Ganancia · Agente de impresión</h1>");
            html.Append("<p class=\"ok\">Activo en <code>127.0.0.1:").Append(config.port).Append("</code></p>");
            html.Append("<div class=\"box\"><strong>Impresoras instaladas</strong><ul>");
            foreach (Dictionary<string, object> printer in GetPrinters())
            {
                html.Append("<li>").Append(HtmlEncode(Convert.ToString(printer["name"])));
                if (Convert.ToBoolean(printer["default"]))
                {
                    html.Append(" <em>(predeterminada)</em>");
                }
                html.Append("</li>");
            }
            html.Append("</ul></div>");
            html.Append("<p>Configuración: <code>").Append(HtmlEncode(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "print-agent.json"))).Append("</code></p>");
            html.Append("<p>Este programa solo escucha en la propia computadora. No está expuesto a internet.</p>");
            html.Append("</body></html>");
            return html.ToString();
        }

        private static string HtmlEncode(string value)
        {
            if (value == null)
            {
                return "";
            }
            return value.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;").Replace("\"", "&quot;");
        }
    }

    internal sealed class PrintRequest
    {
        public bool dryRun { get; set; }
        public List<PrintJob> jobs { get; set; }
    }

    internal sealed class PrintJob
    {
        public string printer { get; set; }
        public string mode { get; set; }
        public int paperWidth { get; set; }
        public int chars { get; set; }
        public bool? cut { get; set; }
        public bool openDrawer { get; set; }
        public List<TicketLine> lines { get; set; }
    }

    internal sealed class TicketLine
    {
        public string type { get; set; }
        public string text { get; set; }
        public string left { get; set; }
        public string right { get; set; }
        public string align { get; set; }
        public bool bold { get; set; }
        public bool big { get; set; }
        public bool underline { get; set; }
        public int lines { get; set; }
        public string data { get; set; }
        public int width { get; set; }
    }

    internal static class TicketRenderer
    {
        private static readonly Encoding Cp850 = GetEncoding();

        public static byte[] BuildRaw(PrintJob job, int paperWidth, int columns)
        {
            if (columns < 16)
            {
                columns = paperWidth == 80 ? 48 : 32;
            }

            using (MemoryStream stream = new MemoryStream())
            {
                Write(stream, 0x1B, 0x40);
                Write(stream, 0x1B, 0x74, 0x02);

                if (job.openDrawer)
                {
                    Write(stream, 0x1B, 0x70, 0x00, 0x19, 0xFA);
                }

                if (job.lines != null)
                {
                    foreach (TicketLine line in job.lines)
                    {
                        if (line == null)
                        {
                            continue;
                        }

                        string type = string.IsNullOrEmpty(line.type) ? "text" : line.type.ToLowerInvariant();
                        if (type == "divider")
                        {
                            WriteText(stream, new string('-', columns), 0, false, false, false, columns);
                        }
                        else if (type == "feed")
                        {
                            int count = line.lines <= 0 ? 1 : line.lines;
                            Write(stream, 0x1B, 0x64, (byte)Math.Min(255, count));
                        }
                        else if (type == "image")
                        {
                            WriteImage(stream, line, paperWidth);
                        }
                        else if (type == "row")
                        {
                            WriteRow(stream, line.left, line.right, line.bold, columns);
                        }
                        else
                        {
                            WriteText(stream, line.text, AlignCode(line.align), line.bold, line.big, line.underline, columns);
                        }
                    }
                }

                bool cut = job.cut == null ? true : job.cut.Value;
                if (cut)
                {
                    Write(stream, 0x1B, 0x64, 0x04);
                    Write(stream, 0x1D, 0x56, 0x42, 0x00);
                }

                return stream.ToArray();
            }
        }

        private static void WriteText(MemoryStream stream, string text, int align, bool bold, bool big,
            bool underline, int columns)
        {
            int width = big ? Math.Max(8, columns / 2) : columns;
            List<string> lines = Wrap(text, width);
            foreach (string line in lines)
            {
                Write(stream, 0x1B, 0x61, (byte)align);
                Write(stream, 0x1B, 0x45, 0x01);
                Write(stream, 0x1B, 0x47, (byte)(bold ? 1 : 0));
                Write(stream, 0x1D, 0x21, (byte)(big ? 0x11 : 0x01));
                Write(stream, 0x1B, 0x2D, (byte)(underline ? 1 : 0));
                byte[] bytes = Cp850.GetBytes(line);
                stream.Write(bytes, 0, bytes.Length);
                stream.WriteByte(0x0A);
            }
            Write(stream, 0x1B, 0x45, 0x00);
            Write(stream, 0x1B, 0x47, 0x00);
            Write(stream, 0x1D, 0x21, 0x00);
            Write(stream, 0x1B, 0x2D, 0x00);
            Write(stream, 0x1B, 0x61, 0x00);
        }

        private static void WriteRow(MemoryStream stream, string left, string right, bool bold, int columns)
        {
            left = left ?? "";
            right = right ?? "";
            if (left.Length + right.Length + 1 <= columns)
            {
                string line = left + new string(' ', columns - left.Length - right.Length) + right;
                WriteText(stream, line, 0, bold, false, false, columns);
            }
            else
            {
                if (left.Length > 0)
                {
                    WriteText(stream, left, 0, bold, false, false, columns);
                }
                if (right.Length > 0)
                {
                    WriteText(stream, right, 2, bold, false, false, columns);
                }
            }
        }

        private static void WriteImage(MemoryStream stream, TicketLine line, int paperWidth)
        {
            if (string.IsNullOrEmpty(line.data))
            {
                return;
            }

            byte[] bytes = ParseDataUrl(line.data);
            if (bytes == null)
            {
                return;
            }

            int maxWidth = paperWidth == 80 ? 576 : 384;
            int requestedWidth = line.width > 0 ? line.width : 160;
            if (requestedWidth > maxWidth)
            {
                requestedWidth = maxWidth;
            }

            try
            {
                using (Image source = Image.FromStream(new MemoryStream(bytes)))
                {
                    int width = requestedWidth;
                    int height = (int)Math.Round(source.Height * (width / (double)source.Width));
                    if (height <= 0)
                    {
                        height = 1;
                    }
                    if (height > 1600)
                    {
                        height = 1600;
                        width = (int)Math.Round(source.Width * (height / (double)source.Height));
                    }

                    using (Bitmap bitmap = new Bitmap(width, height, PixelFormat.Format24bppRgb))
                    using (Graphics graphics = Graphics.FromImage(bitmap))
                    {
                        graphics.Clear(Color.White);
                        graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                        graphics.DrawImage(source, 0, 0, width, height);

                        byte[] raster = ToRaster(bitmap);
                        int bytesPerRow = (width + 7) / 8;
                        Write(stream, 0x1D, 0x76, 0x30, 0x00,
                            (byte)(bytesPerRow & 0xFF), (byte)((bytesPerRow >> 8) & 0xFF),
                            (byte)(height & 0xFF), (byte)((height >> 8) & 0xFF));
                        stream.Write(raster, 0, raster.Length);
                        Write(stream, 0x1B, 0x64, 0x01);
                    }
                }
            }
            catch (Exception ex)
            {
                Log.Write("No se pudo imprimir la imagen: " + ex.Message);
            }
        }

        private static byte[] ParseDataUrl(string data)
        {
            int comma = data.IndexOf(',');
            if (comma < 0)
            {
                return null;
            }
            string meta = data.Substring(0, comma);
            if (meta.IndexOf("base64", StringComparison.OrdinalIgnoreCase) < 0)
            {
                return null;
            }
            try
            {
                return Convert.FromBase64String(data.Substring(comma + 1));
            }
            catch
            {
                return null;
            }
        }

        private static byte[] ToRaster(Bitmap bitmap)
        {
            int width = bitmap.Width;
            int height = bitmap.Height;
            int bytesPerRow = (width + 7) / 8;
            byte[] data = new byte[bytesPerRow * height];

            for (int y = 0; y < height; y++)
            {
                for (int x = 0; x < width; x++)
                {
                    Color color = bitmap.GetPixel(x, y);
                    int luminance = (color.R * 299 + color.G * 587 + color.B * 114) / 1000;
                    if (luminance < 160)
                    {
                        data[y * bytesPerRow + (x / 8)] |= (byte)(0x80 >> (x % 8));
                    }
                }
            }
            return data;
        }

        private static List<string> Wrap(string text, int width)
        {
            List<string> result = new List<string>();
            if (width < 1)
            {
                width = 1;
            }
            if (text == null)
            {
                text = "";
            }

            string[] paragraphs = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n');
            foreach (string paragraph in paragraphs)
            {
                if (paragraph.Length == 0)
                {
                    result.Add("");
                    continue;
                }

                string[] words = paragraph.Split(' ');
                StringBuilder line = new StringBuilder();
                foreach (string rawWord in words)
                {
                    string word = rawWord;
                    while (word.Length > width)
                    {
                        if (line.Length > 0)
                        {
                            result.Add(line.ToString());
                            line.Length = 0;
                        }
                        result.Add(word.Substring(0, width));
                        word = word.Substring(width);
                    }

                    if (line.Length == 0)
                    {
                        line.Append(word);
                    }
                    else if (line.Length + 1 + word.Length <= width)
                    {
                        line.Append(' ').Append(word);
                    }
                    else
                    {
                        result.Add(line.ToString());
                        line.Length = 0;
                        line.Append(word);
                    }
                }
                if (line.Length > 0)
                {
                    result.Add(line.ToString());
                }
            }
            return result;
        }

        private static int AlignCode(string align)
        {
            if (string.Equals(align, "center", StringComparison.OrdinalIgnoreCase))
            {
                return 1;
            }
            if (string.Equals(align, "right", StringComparison.OrdinalIgnoreCase))
            {
                return 2;
            }
            return 0;
        }

        private static void Write(MemoryStream stream, params byte[] bytes)
        {
            stream.Write(bytes, 0, bytes.Length);
        }

        private static Encoding GetEncoding()
        {
            try
            {
                return Encoding.GetEncoding(850);
            }
            catch
            {
                return Encoding.Default;
            }
        }
    }

    internal static class DriverPrinter
    {
        public static void Print(PrintJob job, string printerName, int paperWidth, bool dryRun)
        {
            using (Bitmap bitmap = Render(job, paperWidth))
            {
                if (dryRun)
                {
                    return;
                }

                using (PrintDocument document = new PrintDocument())
                {
                    document.PrinterSettings.PrinterName = printerName;
                    if (!document.PrinterSettings.IsValid)
                    {
                        throw new Exception("Windows no reconoce la impresora \"" + printerName + "\".");
                    }

                    int widthHundredths = paperWidth == 80 ? 315 : 228;
                    int heightHundredths = Math.Max(300, (int)Math.Ceiling(bitmap.Height * 100.0 / 203.0) + 20);
                    try
                    {
                        document.DefaultPageSettings.PaperSize =
                            new PaperSize("MiGanancia", widthHundredths, heightHundredths);
                    }
                    catch
                    {
                    }
                    document.DefaultPageSettings.Margins = new Margins(0, 0, 0, 0);
                    document.OriginAtMargins = false;
                    document.PrintController = new StandardPrintController();
                    document.PrintPage += delegate(object sender, PrintPageEventArgs e)
                    {
                        int targetWidth = e.PageBounds.Width;
                        int targetHeight = (int)Math.Round(bitmap.Height * (targetWidth / (double)bitmap.Width));
                        e.Graphics.InterpolationMode = InterpolationMode.NearestNeighbor;
                        e.Graphics.DrawImage(bitmap, new Rectangle(0, 0, targetWidth, targetHeight));
                    };
                    document.Print();
                }
            }
        }

        private static Bitmap Render(PrintJob job, int paperWidth)
        {
            int width = paperWidth == 80 ? 576 : 384;
            int columns = job.chars > 0 ? job.chars : (paperWidth == 80 ? 48 : 32);
            float fontPx = (float)Math.Floor(width / (columns * 0.62));
            if (fontPx < 18f)
            {
                fontPx = 18f;
            }
            if (fontPx > 24f)
            {
                fontPx = 24f;
            }
            int normalHeight = (int)Math.Ceiling(fontPx * 1.4);
            int bigHeight = (int)Math.Ceiling(fontPx * 2.8);
            int padding = 12;

            Font normal = new Font("Courier New", fontPx, GraphicsUnit.Pixel);
            Font normalBold = new Font(normal, FontStyle.Bold);
            Font big = new Font("Courier New", fontPx * 2f, GraphicsUnit.Pixel);
            Font bigBold = new Font(big, FontStyle.Bold);
            Dictionary<int, Image> images = new Dictionary<int, Image>();
            List<int> imageHeights = new List<int>();
            int totalHeight = padding;

            try
            {
                if (job.lines != null)
                {
                    for (int i = 0; i < job.lines.Count; i++)
                    {
                        TicketLine line = job.lines[i];
                        if (line == null)
                        {
                            continue;
                        }

                        string type = string.IsNullOrEmpty(line.type) ? "text" : line.type.ToLowerInvariant();
                        if (type == "image")
                        {
                            int imageHeight = 0;
                            Image image = LoadImage(line, width, out imageHeight);
                            if (image != null)
                            {
                                images[i] = image;
                                imageHeights.Add(imageHeight);
                                totalHeight += imageHeight + 6;
                            }
                        }
                        else if (type == "feed")
                        {
                            totalHeight += Math.Max(1, line.lines) * normalHeight;
                        }
                        else if (type == "row" || type == "divider")
                        {
                            totalHeight += normalHeight;
                        }
                        else
                        {
                            int count = (line.text ?? "").Split('\n').Length;
                            totalHeight += Math.Max(1, count) * (line.big ? bigHeight : normalHeight);
                        }
                    }
                }

                totalHeight += 24;
                if (totalHeight < 100)
                {
                    totalHeight = 100;
                }
                if (totalHeight > 20000)
                {
                    totalHeight = 20000;
                }

                Bitmap bitmap = new Bitmap(width, totalHeight, PixelFormat.Format24bppRgb);
                using (Graphics graphics = Graphics.FromImage(bitmap))
                {
                    graphics.Clear(Color.White);
                    graphics.TextRenderingHint = System.Drawing.Text.TextRenderingHint.SingleBitPerPixelGridFit;
                    int y = padding;

                    if (job.lines != null)
                    {
                        for (int i = 0; i < job.lines.Count; i++)
                        {
                            TicketLine line = job.lines[i];
                            if (line == null)
                            {
                                continue;
                            }

                            string type = string.IsNullOrEmpty(line.type) ? "text" : line.type.ToLowerInvariant();
                            if (type == "image")
                            {
                                Image image;
                                if (images.TryGetValue(i, out image))
                                {
                                    int imageHeight = image.Height;
                                    int x = (width - image.Width) / 2;
                                    if (x < 0)
                                    {
                                        x = 0;
                                    }
                                    graphics.DrawImage(image, x, y, image.Width, imageHeight);
                                    y += imageHeight + 6;
                                }
                            }
                            else if (type == "feed")
                            {
                                y += Math.Max(1, line.lines) * normalHeight;
                            }
                            else if (type == "divider")
                            {
                                graphics.DrawLine(Pens.Black, 0, y + normalHeight / 2, width, y + normalHeight / 2);
                                y += normalHeight;
                            }
                            else if (type == "row")
                            {
                                Font font = line.bold ? normalBold : normal;
                                StringFormat near = new StringFormat();
                                near.Alignment = StringAlignment.Near;
                                StringFormat far = new StringFormat();
                                far.Alignment = StringAlignment.Far;
                                graphics.DrawString(line.left ?? "", font, Brushes.Black,
                                    new RectangleF(0, y, width, normalHeight), near);
                                graphics.DrawString(line.right ?? "", font, Brushes.Black,
                                    new RectangleF(0, y, width, normalHeight), far);
                                near.Dispose();
                                far.Dispose();
                                y += normalHeight;
                            }
                            else
                            {
                                Font font = line.big ? (line.bold ? bigBold : big) : (line.bold ? normalBold : normal);
                                StringFormat format = new StringFormat();
                                format.Alignment = Align(line.align);
                                format.LineAlignment = StringAlignment.Near;
                                int lineHeight = line.big ? bigHeight : normalHeight;
                                string[] parts = (line.text ?? "").Split('\n');
                                foreach (string part in parts)
                                {
                                    graphics.DrawString(part, font, Brushes.Black,
                                        new RectangleF(0, y, width, lineHeight), format);
                                    y += lineHeight;
                                }
                                format.Dispose();
                            }
                        }
                    }
                }

                return bitmap;
            }
            finally
            {
                foreach (Image image in images.Values)
                {
                    image.Dispose();
                }
                normal.Dispose();
                normalBold.Dispose();
                big.Dispose();
                bigBold.Dispose();
            }
        }

        private static Image LoadImage(TicketLine line, int maxWidth, out int height)
        {
            height = 0;
            if (string.IsNullOrEmpty(line.data))
            {
                return null;
            }

            int comma = line.data.IndexOf(',');
            if (comma < 0)
            {
                return null;
            }
            string meta = line.data.Substring(0, comma);
            if (meta.IndexOf("base64", StringComparison.OrdinalIgnoreCase) < 0)
            {
                return null;
            }

            try
            {
                byte[] bytes = Convert.FromBase64String(line.data.Substring(comma + 1));
                Image source = Image.FromStream(new MemoryStream(bytes));
                int width = line.width > 0 ? line.width : 160;
                if (width > maxWidth)
                {
                    width = maxWidth;
                }
                height = (int)Math.Round(source.Height * (width / (double)source.Width));
                if (height <= 0)
                {
                    height = 1;
                }
                if (height > 1600)
                {
                    height = 1600;
                    width = (int)Math.Round(source.Width * (height / (double)source.Height));
                }

                Bitmap scaled = new Bitmap(width, height, PixelFormat.Format24bppRgb);
                using (Graphics graphics = Graphics.FromImage(scaled))
                {
                    graphics.Clear(Color.White);
                    graphics.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    graphics.DrawImage(source, 0, 0, width, height);
                }
                source.Dispose();
                return scaled;
            }
            catch (Exception ex)
            {
                Log.Write("No se pudo preparar la imagen para el driver: " + ex.Message);
                return null;
            }
        }

        private static StringAlignment Align(string align)
        {
            if (string.Equals(align, "center", StringComparison.OrdinalIgnoreCase))
            {
                return StringAlignment.Center;
            }
            if (string.Equals(align, "right", StringComparison.OrdinalIgnoreCase))
            {
                return StringAlignment.Far;
            }
            return StringAlignment.Near;
        }
    }

    internal static class RawPrinter
    {
        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct DOC_INFO_1
        {
            [MarshalAs(UnmanagedType.LPWStr)]
            public string pDocName;
            [MarshalAs(UnmanagedType.LPWStr)]
            public string pOutputFile;
            [MarshalAs(UnmanagedType.LPWStr)]
            public string pDatatype;
        }

        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool OpenPrinter(string pPrinterName, out IntPtr phPrinter, IntPtr pDefault);

        [DllImport("winspool.drv", SetLastError = true)]
        private static extern bool ClosePrinter(IntPtr hPrinter);

        [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool StartDocPrinter(IntPtr hPrinter, int level, ref DOC_INFO_1 di);

        [DllImport("winspool.drv", SetLastError = true)]
        private static extern bool EndDocPrinter(IntPtr hPrinter);

        [DllImport("winspool.drv", SetLastError = true)]
        private static extern bool StartPagePrinter(IntPtr hPrinter);

        [DllImport("winspool.drv", SetLastError = true)]
        private static extern bool EndPagePrinter(IntPtr hPrinter);

        [DllImport("winspool.drv", SetLastError = true)]
        private static extern bool WritePrinter(IntPtr hPrinter, IntPtr pBytes, int dwCount, out int dwWritten);

        public static void Send(string printerName, byte[] bytes, string documentName)
        {
            IntPtr printer = IntPtr.Zero;
            if (!OpenPrinter(printerName, out printer, IntPtr.Zero))
            {
                throw new Win32Exception(Marshal.GetLastWin32Error(),
                    "No se pudo abrir la impresora \"" + printerName + "\".");
            }

            try
            {
                DOC_INFO_1 info = new DOC_INFO_1();
                info.pDocName = documentName;
                info.pDatatype = "RAW";

                if (!StartDocPrinter(printer, 1, ref info))
                {
                    throw new Win32Exception(Marshal.GetLastWin32Error(),
                        "No se pudo iniciar el trabajo de impresión.");
                }

                try
                {
                    if (!StartPagePrinter(printer))
                    {
                        throw new Win32Exception(Marshal.GetLastWin32Error(),
                            "No se pudo iniciar la página de impresión.");
                    }

                    IntPtr unmanaged = Marshal.AllocCoTaskMem(bytes.Length);
                    try
                    {
                        Marshal.Copy(bytes, 0, unmanaged, bytes.Length);
                        int written;
                        if (!WritePrinter(printer, unmanaged, bytes.Length, out written))
                        {
                            throw new Win32Exception(Marshal.GetLastWin32Error(),
                                "Windows rechazó el envío a la impresora.");
                        }
                        if (written != bytes.Length)
                        {
                            throw new Exception("Se enviaron " + written + " de " + bytes.Length + " bytes.");
                        }
                    }
                    finally
                    {
                        Marshal.FreeCoTaskMem(unmanaged);
                    }

                    EndPagePrinter(printer);
                }
                finally
                {
                    EndDocPrinter(printer);
                }
            }
            finally
            {
                ClosePrinter(printer);
            }
        }
    }

    internal static class Log
    {
        private static readonly object Gate = new object();
        private static readonly string LogPath =
            Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "print-agent.log");

        public static string FilePath
        {
            get { return LogPath; }
        }

        public static void Write(string message)
        {
            lock (Gate)
            {
                try
                {
                    RotateIfNeeded();
                    string line = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "  " + message + Environment.NewLine;
                    File.AppendAllText(LogPath, line, new UTF8Encoding(false));
                }
                catch
                {
                }
            }
        }

        private static void RotateIfNeeded()
        {
            try
            {
                FileInfo info = new FileInfo(LogPath);
                if (info.Exists && info.Length > 2 * 1024 * 1024)
                {
                    string oldPath = LogPath + ".old";
                    if (File.Exists(oldPath))
                    {
                        File.Delete(oldPath);
                    }
                    File.Move(LogPath, oldPath);
                }
            }
            catch
            {
            }
        }
    }
}
