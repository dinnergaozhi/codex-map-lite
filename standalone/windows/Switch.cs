using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using System.Windows.Automation;
using System.Runtime.InteropServices;
using System.IO;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Web.WebView2.Core;
using System.Threading.Tasks;
using System.Linq;

public sealed partial class MapSwitch : Form {
    [StructLayout(LayoutKind.Sequential)] struct Rect {public int L,T,R,B;}
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool IsWindow(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr h,out Rect r);
    [DllImport("user32.dll")] static extern bool ClientToScreen(IntPtr h,ref Point p);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr h);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h,IntPtr after,int x,int y,int w,int ht,uint flags);
    IntPtr target;
    uint targetProcess;
    DateTime lostSince;
    static string destination="";
    static System.IO.MemoryMappedFiles.MemoryMappedViewAccessor slot;
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
    static bool codexWindow(IntPtr h){
        uint pid;
        if(h==IntPtr.Zero||GetWindowThreadProcessId(h,out pid)==0)return false;
        try{using(var p=System.Diagnostics.Process.GetProcessById((int)pid)){
            return String.Equals(p.ProcessName,"ChatGPT",StringComparison.OrdinalIgnoreCase)||
                   String.Equals(p.ProcessName,"Codex",StringComparison.OrdinalIgnoreCase);
        }}catch{return false;}
    }
    static bool valid(string data){
        return data!=null&&data.Length<=4096&&System.Text.RegularExpressions.Regex.IsMatch(data,@"\A[A-Za-z0-9+/]*={0,2}\z");
    }
    readonly bool test;
    static System.Threading.EventWaitHandle request,rendered,queued,failed;
    static bool opening, checking, denied;
    static string capture;
    static int result;
    readonly string url;
    readonly Form panel=new Form();
    readonly Timer tick=new Timer{Interval=80};
    readonly ContextMenuStrip menu=new ContextMenuStrip();
    readonly ToolTip hint=new ToolTip();
    readonly Label wait=new Label{Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleCenter,Text="正在读取本机会话…"};
    WebView2 browser;
    Rectangle appBox,header;
    DateTime nextMeasure;
    string threadTitle;
    double scale=1;
    int hover=-1,pressed=-1;
    bool active,dragging,custom,started,finished,locked;
    Point down,anchor;
    volatile bool measuring;
    double rightOffset,topOffset;
    int px(double v){return (int)Math.Round(v*scale);}
    static void log(string s){Console.WriteLine(s);Console.Out.Flush();}
    protected override bool ShowWithoutActivation {get{return true;}}
    protected override CreateParams CreateParams {
        get {var p=base.CreateParams;p.ExStyle|=0x80;return p;}
    }
    static void front(Form f){SetWindowPos(f.Handle,new IntPtr(-1),0,0,0,0,0x13);}
    // MainWindowHandle can point at a transparent companion window, even
    // while the real chat is maximized. Only bind to a Codex workspace.
    static AutomationElement findHeader(AutomationElement node,int depth){
        if(depth==0)return null;
        foreach(AutomationElement child in node.FindAll(TreeScope.Children,Condition.TrueCondition)){
            var cls=child.Current.ClassName;
            if(cls.Contains("shell-header-controls"))return child;
            if(cls.Contains("app-shell-left-panel")||cls.Contains("thread-scroll-container"))continue;
            if(child.Current.ControlType!=ControlType.Group)continue;
            var match=findHeader(child,depth-1);
            if(match!=null)return match;
        }
        return null;
    }
    static Rectangle workspaceHeader(IntPtr handle,out string title){
        title="";
        var win=AutomationElement.FromHandle(handle);
        var doc=win.FindFirst(TreeScope.Descendants,new PropertyCondition(AutomationElement.AutomationIdProperty,"RootWebArea"));
        if(doc==null)return Rectangle.Empty;
        var node=findHeader(doc,5);
        if(node==null)return Rectangle.Empty;
        var b=node.Current.BoundingRectangle;
        if(b.IsEmpty||b.Width<250||b.Height<15)return Rectangle.Empty;
        title=doc.Current.Name;
        return new Rectangle((int)b.Left,(int)b.Top,(int)b.Width,(int)b.Height);
    }
    static Rectangle firstBar;
    static string firstTitle;
    static Task<CoreWebView2Environment> environment;
    static Task<CoreWebView2Environment> prepare(){
        string dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"CodexMapLite","WebView091");
        return CoreWebView2Environment.CreateAsync(null,dir,null);
    }
    static IntPtr findWorkspace(int[] processes){
        var fg=GetForegroundWindow();
        if(codexWindow(fg)){
            try{
                firstBar=workspaceHeader(fg,out firstTitle);
                if(!firstBar.IsEmpty)return fg;
            }catch(ElementNotAvailableException){}
        }
        var windows=AutomationElement.RootElement.FindAll(TreeScope.Children,
            new PropertyCondition(AutomationElement.ClassNameProperty,"Chrome_WidgetWin_1"));
        var result=IntPtr.Zero;
        foreach(AutomationElement win in windows){
            try{
                if(!processes.Contains(win.Current.ProcessId))continue;
                var h=new IntPtr(win.Current.NativeWindowHandle);
                if(!IsWindowVisible(h))continue;
                string title;
                var bar=workspaceHeader(h,out title);
                if(bar.IsEmpty)continue;
                if(result==IntPtr.Zero||h==fg){result=h;firstBar=bar;firstTitle=title;}
                if(h==fg)break;
            }catch(ElementNotAvailableException){}
        }
        return result;
    }
    [STAThread]
    public static int Main(string[] args){
        try{
            if(args.Length==1&&args[0]=="--runtime"){
                log(CoreWebView2Environment.GetAvailableBrowserVersionString());
                return 0;
            }
            var url=Console.ReadLine();
            if(url==null||!System.Text.RegularExpressions.Regex.IsMatch(url,@"^http://127\.0\.0\.1:[0-9]+/#[0-9a-f]{64}$"))return 2;
            destination=Console.ReadLine();
            if(!valid(destination))return 2;
            checking=args.Contains("--check");
            opening=checking||args.Contains("--show");
            if(checking && args.Length==2)capture=args[1];
            SetThreadDpiAwarenessContext(new IntPtr(-4));
            Application.EnableVisualStyles();
            bool first;
            const string name=@"Local\CodexMapLite09Native";
            using(var mutex=new System.Threading.Mutex(true,name,out first))
            using(var memory=System.IO.MemoryMappedFiles.MemoryMappedFile.CreateOrOpen(name+"Target",4100))
            using(var view=memory.CreateViewAccessor())
            using(request=new System.Threading.EventWaitHandle(false,System.Threading.EventResetMode.AutoReset,name+"Show"))
            using(queued=new System.Threading.EventWaitHandle(false,System.Threading.EventResetMode.ManualReset,name+"Queued"))
            using(failed=new System.Threading.EventWaitHandle(false,System.Threading.EventResetMode.ManualReset,name+"Failed"))
            using(rendered=new System.Threading.EventWaitHandle(false,System.Threading.EventResetMode.ManualReset,name+"Rendered")){
                slot=view;
                if(!first){
                    if(!opening){log("already running");return 0;}
                    if(checking)return 4;
                    using(var writer=new System.Threading.Mutex(false,name+"Writer")){
                        try{if(!writer.WaitOne(1000))return 5;}catch(System.Threading.AbandonedMutexException){}
                        try{
                            byte[] data=System.Text.Encoding.ASCII.GetBytes(destination);
                            slot.Write(0,data.Length);
                            if(data.Length>0)slot.WriteArray(4,data,0,data.Length);
                            rendered.Reset();queued.Reset();failed.Reset();request.Set();
                            var reply=System.Threading.WaitHandle.WaitAny(new[]{queued,rendered,failed},8000);
                            if(reply>1){log("missing");return 5;}
                            log(reply==0?"queued":"rendered");return 0;
                        }finally{writer.ReleaseMutex();}
                    }
                }
                if(opening&&(checking||codexWindow(GetForegroundWindow())))environment=prepare();
                IntPtr target=IntPtr.Zero;
                int attempts=opening?3:8;
                for(int i=0;i<attempts&&target==IntPtr.Zero;i++){
                    var ids=new[]{"ChatGPT","Codex"}.SelectMany(n=>System.Diagnostics.Process.GetProcessesByName(n))
                       .Select(p=>p.Id).ToArray();
                    target=findWorkspace(ids);
                    if(target==IntPtr.Zero&&i+1<attempts)System.Threading.Thread.Sleep(opening?200:500);
                }
                if(target==IntPtr.Zero){log("no workspace");return 3;}
                using(var f=new MapSwitch(target,url,checking)){
                    var handle=f.Handle;
                    f.BeginInvoke((Action)delegate{f.update();});
                    f.tick.Start();
                    Task.Run(delegate{
                        try{Console.ReadLine();f.BeginInvoke((Action)delegate{f.Close();});}catch{}
                    });
                    Application.Run();
                }
            }
            return result;
        }catch(Exception e){log("host error "+e.GetType().Name+" "+e.HResult);return 1;}
    }
    MapSwitch(IntPtr handle,string local,bool testing){
        target=handle;url=local;test=testing;
        GetWindowThreadProcessId(target,out targetProcess);
        foreach(Form f in new Form[]{this,panel}){
            f.AutoScaleMode=AutoScaleMode.None;f.FormBorderStyle=FormBorderStyle.None;
            f.StartPosition=FormStartPosition.Manual;f.ShowInTaskbar=false;
            f.TopMost=true;f.BackColor=Color.White;
        }
        Text="Codex Map Lite · 对话切换";panel.Text="Codex Map Lite · 会话地图";
        DoubleBuffered=true;panel.Controls.Add(wait);
        menu.Items.Add("恢复默认位置",null,delegate{custom=false;layout();});
        menu.Items.Add("退出切换框",null,delegate{log("disabled");Close();});
        ContextMenuStrip=menu;
        hint.SetToolTip(this,"拖动左侧圆点可移动，右键退出切换框");
        panel.FormClosing+=(s,e)=>{if(!finished){e.Cancel=true;choose(false);}};
        FormClosing+=finishSaving;
        FormClosed+=(s,e)=>{finished=true;tick.Stop();panel.Dispose();hint.Dispose();menu.Dispose();Application.ExitThread();};
        tick.Tick+=(s,e)=>update();
        Microsoft.Win32.SystemEvents.SessionSwitch+=sessionChanged;
        FormClosed+=(s,e)=>Microsoft.Win32.SystemEvents.SessionSwitch-=sessionChanged;
        header=firstBar;threadTitle=firstTitle;
        nextMeasure=DateTime.UtcNow.AddSeconds(1);
        layout();
        log("ready "+appBox+" dpi="+GetDpiForWindow(target)+" switch="+Bounds+" workspace="+panel.Bounds);
        
    }
    bool flushing,canClose;
    async void finishSaving(object sender, FormClosingEventArgs e){
        if(canClose||denied||browser==null||browser.CoreWebView2==null)return;
        e.Cancel=true;
        if(flushing)return;
        flushing=true;
        await Task.Yield();
        try{
            var web=browser.CoreWebView2;
            await web.ExecuteScriptAsync("window.mapSaved=false; if(window.flushMap)window.flushMap().then(()=>window.mapSaved=true,()=>window.mapSaved='error');else window.mapSaved=true");
            for(int i=0;i<80;i++){
                await Task.Delay(50);
                string state=await web.ExecuteScriptAsync("window.mapSaved");
                if(state=="true")break;
                if(state=="\"error\""){log("save failed");break;}
            }
        }catch{log("view closed");}
        canClose=true;
        Close();
    }
    void sessionChanged(object s,Microsoft.Win32.SessionSwitchEventArgs e){
        if(e.Reason==Microsoft.Win32.SessionSwitchReason.SessionLock)locked=true;
        if(e.Reason==Microsoft.Win32.SessionSwitchReason.SessionUnlock)locked=false;
    }
    Rectangle window(){
        Rect r;Point origin=Point.Empty;
        if(!GetClientRect(target,out r)||!ClientToScreen(target,ref origin))return Rectangle.Empty;
        return new Rectangle(origin,new Size(r.R,r.B));
    }
    void layout(){
        scale=Math.Max(1,GetDpiForWindow(target)/96.0);
        appBox=window();
        int w=px(146),h=px(36);
        int right=custom?px(rightOffset):px(header.Width>=px(520)?120:10);
        int top=custom?px(topOffset):header.Top-appBox.Top+(header.Height-h)/2;
        // Leave the original Map toolbar unobstructed. Keep the switch in
        // Codex's title strip, clear of minimize/maximize/close.
        if(active&&!custom){
            top=Math.Max(0,(header.Top-appBox.Top-h)/2);
            right=Math.Min(px(176),Math.Max(0,(appBox.Width-w)/2));
        }
        Bounds=new Rectangle(appBox.X+Math.Max(2,Math.Min(appBox.Width-w-2,appBox.Width-right-w)),
            appBox.Y+Math.Max(2,Math.Min(appBox.Height-h-2,top)),w,h);
        using(var path=round(new RectangleF(0,0,w,h),px(13))){
            var old=Region;Region=new Region(path);if(old!=null)old.Dispose();
        }
        panel.Bounds=coverage(appBox,header);
        Invalidate();
    }
    static Rectangle coverage(Rectangle client,Rectangle bar){
        if(bar.IsEmpty||bar.Left<client.Left-2||bar.Top<client.Top-2||
            bar.Right>client.Right+2||bar.Bottom>client.Bottom)return Rectangle.Empty;
        // The workspace header identifies the top inset only. Its horizontal
        // bounds exclude the native sidebar and sometimes a right panel.
        return Rectangle.FromLTRB(client.Left,Math.Max(client.Top,bar.Top),client.Right,client.Bottom);
    }
    void measure(){
        if(measuring)return;
        measuring=true;
        var origin=appBox;
        var expected=target;
        Task.Run(delegate{
            try{
                string title;
                var found=workspaceHeader(expected,out title);
                BeginInvoke((Action)delegate{
                    if(finished||expected!=target||origin!=appBox)return;
                    if(coverage(origin,found).IsEmpty){panel.Hide();Hide();header=Rectangle.Empty;return;}
                    if(found!=header){header=found;layout();}
                    if(threadTitle!=title){
                        threadTitle=title;
                        if(active)syncThread();
                    }
                });
            }catch{}finally{measuring=false;}
        });
    }
    bool canShow(){
        var fg=GetForegroundWindow();
        bool focus=fg==target||fg==Handle||fg==panel.Handle||menu.Visible;
        return (test||focus)&&!locked&&!IsIconic(target)&&IsWindowVisible(target);
    }
    bool deferred;
    IntPtr lastCandidate;
    DateTime nextProbe;
    bool probing;
    void followWindow(){
        var h=GetForegroundWindow();
        if(test||probing||h==target||h==Handle||h==panel.Handle||menu.Visible)return;
        if(h==lastCandidate&&DateTime.UtcNow<nextProbe)return;
        lastCandidate=h;nextProbe=DateTime.UtcNow.AddSeconds(2);
        if(!codexWindow(h))return;
        probing=true;
        Task.Run(delegate{
            string title="";
            Rectangle bar=Rectangle.Empty;
            try{bar=workspaceHeader(h,out title);}catch{}
            try{BeginInvoke((Action)delegate{
                probing=false;
                if(finished||bar.IsEmpty||GetForegroundWindow()!=h||!IsWindow(h))return;
                if(active&&!opening&&!confirming){active=false;panel.Hide();}
                target=h;header=bar;threadTitle=title;custom=false;
                GetWindowThreadProcessId(target,out targetProcess);
                layout();log("workspace changed");
            });}catch{}
        });
    }
    void update(){
        if(finished||flushing)return;
        if(!confirming&&request.WaitOne(0)){
            int n=slot.ReadInt32(0);
            if(n<0||n>4096){failed.Set();return;}
            var data=new byte[n];
            if(n>0){slot.ReadArray(4,data,0,n);slot.WriteArray(4,new byte[n],0,n);}
            var value=System.Text.Encoding.ASCII.GetString(data);
            if(!valid(value)){failed.Set();return;}
            destination=value;opening=true;deferred=false;
        }
        followWindow();
        uint pid;
        if(!IsWindow(target)||GetWindowThreadProcessId(target,out pid)==0||pid!=targetProcess){
            if(panel.Visible)panel.Hide();
            if(Visible)Hide();
            target=IntPtr.Zero;
            if(lostSince==default(DateTime))lostSince=DateTime.UtcNow;
            if(test||DateTime.UtcNow-lostSince>TimeSpan.FromSeconds(15)){failed.Set();Close();}
            return;
        }
        lostSince=default(DateTime);
        if(!canShow()){
            if(tick.Interval!=240)tick.Interval=240;
            if(Visible)Hide();
            if(panel.Visible)panel.Hide();
            // Acknowledge the intent without showing a topmost window over
            // another application. Keep it until this workspace regains focus.
            if(!test&&!deferred&&(opening||confirming)){
                opening=deferred=true;
                queued.Set();log("queued");
            }
            return;
        }
        if(tick.Interval!=80)tick.Interval=80;
        var client=window();
        if(client!=appBox&&!dragging){
            if(!header.IsEmpty){
                header.Offset(client.Left-appBox.Left,client.Top-appBox.Top);
                header.Width+=client.Width-appBox.Width;
            }
            layout();measure();
        }
        if(DateTime.UtcNow>=nextMeasure){
            nextMeasure=DateTime.UtcNow.AddMilliseconds(active?1800:3000);
            measure();
        }
        if(coverage(appBox,header).IsEmpty)return;
        if(opening&&deferred&&confirming)return;
        if(opening){
            opening=deferred=false;
            if(confirming)return;
            choose(true);
            Confirm();
        }
        if(active&&!panel.Visible){panel.Show();front(panel);}
        if(!Visible){Show();front(this);log("visible "+(active?"map":"chat"));}
        if(active&&panel.Visible&&GetForegroundWindow()==panel.Handle)front(this);
    }
    async void startMap(){
        if(started)return;
        started=true;
        try{
            browser=new WebView2{Dock=DockStyle.Fill};
            panel.Controls.Add(browser);
            browser.BringToFront();
            var env=await (environment??prepare());
            await browser.EnsureCoreWebView2Async(env);
            var web=browser.CoreWebView2;
            web.ProcessFailed+=(s,e)=>{
                if(finished||browser==null||browser.CoreWebView2!=web)return;
                if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.BrowserProcessExited||
                    e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited){
                    log("view crashed");result=7;canClose=true;Close();
                }
            };
            web.Settings.AreDevToolsEnabled=false;
            web.Settings.AreBrowserAcceleratorKeysEnabled=false;
            web.Settings.IsPasswordAutosaveEnabled=false;
            web.Settings.IsGeneralAutofillEnabled=false;
            web.Settings.AreDefaultContextMenusEnabled=false;
            web.Settings.IsStatusBarEnabled=false;
            web.Settings.IsWebMessageEnabled=true;
            var origin=new Uri(url).GetLeftPart(UriPartial.Authority)+"/";
            web.WebMessageReceived+=(s,e)=>{
                if(e.Source!=origin)return;
                if(e.WebMessageAsJson.StartsWith("{")&&active&&!test){jump(e.WebMessageAsJson);return;}
                if(e.WebMessageAsJson=="\"locked\""){denied=true;log("locked");}
                if(e.WebMessageAsJson=="\"chat\"")choose(false);
            };
            web.NewWindowRequested+=(s,e)=>{e.Handled=true;};
            web.NavigationStarting+=(s,e)=>{if(e.Uri!=url&&e.Uri!=origin)e.Cancel=true;};
            web.NavigationCompleted+=(s,e)=>syncThread();
            web.Navigate(url);
        }catch(Exception ex){
            environment=null;
            log("view error "+ex.GetType().Name+" "+ex.HResult);
            if(test)log(ex.StackTrace);
            started=false;
            if(browser!=null){browser.Dispose();browser=null;}
            wait.Text="地图加载失败，点击「对话」返回";wait.BringToFront();
        }
    }
    void syncThread(){
        if(browser==null||browser.CoreWebView2==null||finished)return;
        // Pass a literal, never interpolate raw conversation titles into JavaScript.
        string encoded=Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(threadTitle??""));
        browser.CoreWebView2.ExecuteScriptAsync("window.mapThread?.('"+encoded+"')");
    }
    void choose(bool map){
        if(!map)opening=deferred=false;
        if(!map&&denied){Close();return;}
        if(map&&coverage(appBox,header).IsEmpty)return;
        active=map;
        layout();
        if(map){
            panel.Show();front(panel);front(this);
            if(started)measure();
            if(started)syncThread();else startMap();
        }else{
            panel.Hide();
            if(!test)SetForegroundWindow(target);
        }
        log(map?"map":"chat");
        Invalidate();
    }
    static GraphicsPath round(RectangleF r,float radius){
        var path=new GraphicsPath();float d=2*radius;
        path.AddArc(r.Left,r.Top,d,d,180,90);path.AddArc(r.Right-d,r.Top,d,d,270,90);
        path.AddArc(r.Right-d,r.Bottom-d,d,d,0,90);path.AddArc(r.Left,r.Bottom-d,d,d,90,90);
        path.CloseFigure();return path;
    }
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;g.SmoothingMode=SmoothingMode.AntiAlias;
        g.ScaleTransform((float)scale,(float)scale);
        using(var bg=round(new RectangleF(.55f,.55f,144.9f,34.9f),13))
        using(var p=new Pen(Color.FromArgb(208,216,227),1)) g.DrawPath(p,bg);
        using(var dot=new SolidBrush(Color.FromArgb(151,163,182))){
            foreach(int x in new[]{9,13})foreach(int y in new[]{13,18,23})g.FillEllipse(dot,x-1.2f,y-1.2f,2.4f,2.4f);
        }
        for(int i=0;i<2;i++){
            var r=new RectangleF(i==0?22:70,4,i==0?46:72,28);
            bool selected=active==(i==1);
            using(var bg=round(r,11))
            using(var b=new SolidBrush(selected?Color.FromArgb(17,24,39):Color.FromArgb(240,244,249)))
                if(selected||hover==i)g.FillPath(b,bg);
            using(var format=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center})
            using(var font=new Font("Microsoft YaHei UI",12.1f,FontStyle.Bold,GraphicsUnit.Pixel))
            using(var text=new SolidBrush(selected?Color.White:Color.FromArgb(100,112,131))){
                g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
                g.DrawString(i==0?"对话":"会话地图",font,text,r,format);
            }
        }
    }
    int hit(int x){return x<px(22)?-1:x<px(69)?0:1;}
    protected override void OnMouseDown(MouseEventArgs e){
        if(e.Button!=MouseButtons.Left)return;
        pressed=hit(e.X);down=Cursor.Position;anchor=Location;Capture=true;
        dragging=pressed<0;
    }
    protected override void OnMouseMove(MouseEventArgs e){
        int h=hit(e.X);
        if(dragging){
            var p=Cursor.Position;
            custom=true;
            rightOffset=(appBox.Right-anchor.X-(p.X-down.X)-Width)/scale;
            topOffset=(anchor.Y+p.Y-down.Y-appBox.Top)/scale;
            layout();
        }
        if(h!=hover){hover=h;Invalidate();}
        Cursor=dragging||h<0?Cursors.SizeAll:Cursors.Hand;
    }
    protected override void OnMouseLeave(EventArgs e){hover=-1;Invalidate();}
    protected override void OnMouseUp(MouseEventArgs e){
        if(e.Button!=MouseButtons.Left)return;
        Capture=false;dragging=false;
        if(pressed>=0&&pressed==hit(e.X))choose(pressed==1);
        pressed=-1;
    }
    bool confirming;
    async void Confirm(){
        confirming=true;
        try{
            for(int i=0;i<(test?150:32);i++){
                await Task.Delay(200);
                if(finished||!active||!started||denied)break;
                if(deferred)return;
                if(browser==null||browser.CoreWebView2==null||!panel.Visible)continue;
                var web=browser.CoreWebView2;
                // WebView2 ExecuteScriptAsync does not await JavaScript promises.
                var ready=await web.ExecuteScriptAsync("!!window.confirmMap && document.documentElement.dataset.ready==='true' && !document.hidden");
                if(deferred)return;
                if(ready!="true")continue;
                await web.ExecuteScriptAsync("window.mapConfirmed=null; window.confirmMap('"+destination+"').then(ok=>window.mapConfirmed=ok,()=>window.mapConfirmed=false)");
                for(int j=0;j<(test?120:32)&&!finished&&!denied&&active;j++){
                    await Task.Delay(150);
                    if(deferred)return;
                    var state=await web.ExecuteScriptAsync("window.mapConfirmed");
                    if(state=="false"&&destination.Length>0){destination="";failed.Set();log("missing");return;}
                    if(!panel.Visible||state!="true")continue;
                    if(deferred)return;
                    if(!active||!panel.Visible||!canShow())continue;
                    if(panel.Bounds!=coverage(appBox,header))throw new InvalidOperationException();
                    if(test){
                        log("full-width ok "+panel.Bounds);
                        var layout=await web.ExecuteScriptAsync("({width:innerWidth,sidebar:$('side').offsetWidth,canvas:$('viewport').offsetWidth,detail:$('detail').offsetWidth,tabs:document.querySelectorAll('#top .tabs button').length,tools:$('tools').offsetWidth,selected:!!document.querySelector('.picked'),version:$('mapVersion').textContent})");
                        log("layout="+layout);
                        if(await web.ExecuteScriptAsync("!!($('side').offsetWidth && $('viewport').offsetWidth && $('detail').offsetWidth && $('tools').offsetWidth && document.querySelectorAll('#top .tabs button').length===4 && document.querySelector('.picked') && document.querySelector('#paper .question'))")!="true")throw new InvalidOperationException();
                        if(!String.IsNullOrEmpty(capture)){
                            using(var stream=new FileStream(capture,FileMode.CreateNew,FileAccess.Write)){
                                await web.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
                            }
                        }
                        var e=new MouseEventArgs(MouseButtons.Left,1,px(46),px(18),0);
                        OnMouseDown(e);OnMouseUp(e);
                        if(active||panel.Visible)throw new InvalidOperationException();
                        log("toggle-back ok");Close();return;
                    }
                    destination="";rendered.Set();log("rendered");return;
                }
                break;
            }
        }catch(Exception e){log("check error "+e.GetType().Name);}
        finally{confirming=false;}
        destination="";log("not rendered");failed.Set();
        if(test){result=6;Close();}
    }
}
