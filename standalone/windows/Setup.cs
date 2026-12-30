using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly:System.Reflection.AssemblyVersion("1.0.0.0")]
[assembly:System.Reflection.AssemblyProduct("Codex Map Lite")]
sealed class Setup : Form {
    static readonly string packageVersion=typeof(Setup).Assembly.GetName().Version.ToString(3);
#if INSTALL
    const string mode="install";
#elif REMOVE
    const string mode="remove";
#else
    const string mode="doctor";
#endif
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc callback,IntPtr arg);
    delegate bool EnumProc(IntPtr h,IntPtr arg);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr hwnd,StringBuilder text,int max);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h,uint msg,IntPtr w,IntPtr l);
    static string dir=AppDomain.CurrentDomain.BaseDirectory;
    static string app=Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA"),"CodexMapLite","marketplace","plugins","codex-map-lite");
    static string snapshot,node;
    static int result;
    readonly Color ink=Color.FromArgb(24,40,65), muted=Color.FromArgb(90,107,132),
       blue=Color.FromArgb(24,99,220),green=Color.FromArgb(11,128,93),red=Color.FromArgb(181,56,53);
    readonly Label[] rows=new Label[5];
    Label heading,summary,hint;
    Button primary,close,updates,report;
    string expected;
    bool busy;
    string next;
    float scale;
    int px(int x){return (int)Math.Round(x*scale);}
    Rectangle box(int x,int y,int w,int h){return new Rectangle(px(x),px(y),px(w),px(h));}
    Font font(int n,bool bold=false){return new Font("Microsoft YaHei UI",px(n),bold?FontStyle.Bold:FontStyle.Regular,GraphicsUnit.Pixel);}
    Label label(string text,int x,int y,int w,int h,int size,Color color,bool bold=false){
        var l=new Label{Text=text,Bounds=box(x,y,w,h),Font=font(size,bold),ForeColor=color,TextAlign=ContentAlignment.MiddleLeft,UseMnemonic=false};
        Controls.Add(l);return l;
    }
    Button button(string text,int x,int w){
        var b=new Button{Text=text,Bounds=box(x,438,w,39),Font=font(14,true),FlatStyle=FlatStyle.Flat,Cursor=Cursors.Hand};
        b.FlatAppearance.BorderSize=0;Controls.Add(b);return b;
    }
    Setup(){
        using(var g=CreateGraphics())scale=g.DpiX/96f;
        AutoScaleMode=AutoScaleMode.None;
        ClientSize=new Size(px(544),px(504));StartPosition=FormStartPosition.CenterScreen;
        FormBorderStyle=FormBorderStyle.FixedSingle;MaximizeBox=false;BackColor=Color.White;
        Text="Codex Map Lite  ·  "+(mode=="remove"?"卸载插件":mode=="doctor"?"环境检测":"安装插件");
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Controls.Add(new PictureBox{Bounds=box(30,23,32,32),Image=Icon.ToBitmap(),SizeMode=PictureBoxSizeMode.Zoom});
        label("Codex Map Lite",73,20,265,38,18,ink,true);
        label("v"+packageVersion,422,21,92,36,14,muted).TextAlign=ContentAlignment.MiddleRight;
        heading=label("正在检测环境…",30,76,485,42,25,ink,true);
        summary=label("请稍候",31,120,486,44,14,muted);
        var names=new[]{"系统","Node.js","Codex","WebView2","项目授权"};
        for(int i=0;i<names.Length;i++){
            var bg=Color.FromArgb(245,248,252);
            var key=label("    "+names[i],30,179+i*38,150,37,14,ink,true);
            rows[i]=label("等待检测",180,179+i*38,334,37,14,muted);
            key.BackColor=rows[i].BackColor=bg;
        }
        hint=label("",31,378,482,48,13,muted);
        primary=button("请稍候",340,174);primary.BackColor=blue;primary.ForeColor=Color.White;
        close=button("关闭",232,96);close.BackColor=Color.FromArgb(237,242,249);close.ForeColor=ink;
        updates=button("检查更新",30,94);
        report=button("诊断报告",130,94);
        updates.Visible=report.Visible=mode!="remove";
        updates.Click+=async(s,e)=>await Run("check-update");
        report.Click+=async(s,e)=>await Run("diagnose");
        close.Click+=(s,e)=>Close();
        primary.Click+=async(s,e)=>await Run(next);
        FormClosing+=(s,e)=>{if(busy)e.Cancel=true;};
        Shown+=async(s,e)=>await Run(mode=="remove"?"confirm":mode);
    }
    void row(int i,string text,Color color){
        rows[i].Text=text;rows[i].ForeColor=color;
    }
    void state(string title,string sub,string note,string action,string op){
        heading.Text=title;summary.Text=sub;hint.Text=note;
        primary.Text=action;next=op;
        primary.BackColor=op=="remove"?red:blue;
    }
    static string Node(){
        var dirs=(Environment.GetEnvironmentVariable("PATH")??"").Split(';').ToList();
        dirs.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),"nodejs"));
        foreach(var entry in dirs){
            string d=entry.Trim('"');
            if(d.Length<3||d[1]!=':'||d[2]!='\\')continue;
            string exe=Path.Combine(d,"node.exe");
            if(File.Exists(exe))return exe;
        }
        throw new InvalidOperationException("没有找到 Node.js。请安装 Node.js 24 LTS x64，重新打开安装包。");
    }
    static Dictionary<string,object> Call(string op,string folder=null){
        string args="install.cjs "+op;
        if(folder!=null)args+=" \""+folder.TrimEnd('\\')+(folder.EndsWith("\\")?"\\\\":"")+"\"";
        var start=new ProcessStartInfo(node,args){WorkingDirectory=dir,UseShellExecute=false,CreateNoWindow=true,
            RedirectStandardOutput=true,RedirectStandardError=true,StandardOutputEncoding=Encoding.UTF8};
        start.EnvironmentVariables["CODEX_MAP_CHILD"]="1";
        using(var p=Process.Start(start)){
            p.BeginErrorReadLine();
            var text=p.StandardOutput.ReadToEnd();
            p.WaitForExit();
            var data=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(text);
            if(data==null)throw new InvalidOperationException("请检查 Node.js 版本及安装包是否完整。");
            if(data.ContainsKey("error"))throw new InvalidOperationException((string)data["error"]);
            if(p.ExitCode!=0)throw new InvalidOperationException("操作未完成，请检查环境。");
            return data;
        }
    }
    // Close only the switch that belongs to this installation. Leave the Codex
    // client, other Node processes, and separate desktop editions untouched.
    static void CloseSwitch(){
        foreach(var p in Process.GetProcessesByName("MapSwitch")){
            string path;
            try{path=p.MainModule.FileName;}catch{continue;}
            var supported=Enumerable.Range(1,9).Select(i=>"0.9."+i).Concat(new[]{packageVersion});
            if(!supported.Any(v=>String.Equals(path,Path.Combine(app,"windows",v,"MapSwitch.exe"),StringComparison.OrdinalIgnoreCase)))continue;
            EnumWindows(delegate(IntPtr h,IntPtr arg){
                uint pid;GetWindowThreadProcessId(h,out pid);
                if(pid!=p.Id)return true;
                var title=new StringBuilder(128);GetWindowText(h,title,128);
                if(title.ToString()=="Codex Map Lite · 对话切换")PostMessage(h,16,IntPtr.Zero,IntPtr.Zero);
                return true;
            },IntPtr.Zero);
            if(!p.WaitForExit(5000))throw new InvalidOperationException("请右键退出 Lite 切换框，再重试。");
        }
    }
    void display(Dictionary<string,object> data){
        string account=(string)data["account"];
        row(1,"v"+data["node"]+"   ·   x64",green);
        row(2,(string)data["codex"]+"   ·   支持插件",green);
        row(3,(string)data["web"],green);
        row(4,account=="ready"?"已授权当前账号的项目":account=="select"?"已登录，尚未选择项目":"请在 Codex 登录 ChatGPT 后重试",account=="ready"?green:muted);
    }
    async Task Run(string op){
        if(op=="close"){Close();return;}
        busy=true;primary.Enabled=close.Enabled=report.Enabled=updates.Enabled=false;
        result=0;
        try{
            if(!File.Exists(Path.Combine(dir,"install.cjs")))throw new InvalidOperationException("请先解压全部文件，再从同一目录打开。");
            row(0,"Windows   ·   64 位",green);
            node=Node();
            if(op=="diagnose"){
                var data=await Task.Run(()=>Call("diagnose"));
                using(var save=new SaveFileDialog{Title="保存本机诊断报告",FileName="CodexMapLite-diagnostics.json",Filter="JSON 文件|*.json"}){
                    if(save.ShowDialog(this)==DialogResult.OK){
                        File.WriteAllText(save.FileName,new JavaScriptSerializer().Serialize(data),new UTF8Encoding(false));
                        hint.Text="已保存环境与版本信息。报告不含账号标识、路径和会话正文。";
                    }
                }
                return;
            }
            if(op=="check-update"){
                hint.Text="正在核对更新源和发布签名…";
                var update=await Task.Run(()=>Call("check-update"));
                if((bool)update["available"]){
                    expected=(string)update["sha256"];
                    state("发现新版本 v"+update["version"],"更新签名已通过验证。安装前请保存未完成的编辑。","升级会关闭切换框，保留项目授权、收藏和备注。","一键升级","upgrade");
                }else if(update.ContainsKey("manual"))hint.Text="当前包未配置发布者，仅支持手动安装新版完整包。";
                else hint.Text=(bool)update["configured"]?"已是此更新源提供的最新版本。":"未找到更新源。请把 latest.json 和新版 ZIP 放在解压目录的上一级。";
                return;
            }
            if(op=="upgrade"){
                heading.Text="正在升级…";
                var data=await Task.Run(()=>{CloseSwitch();return Call("upgrade",expected);});
                if(!data.ContainsKey("installed"))throw new InvalidOperationException("更新源已变化，请重新检查。");
                dir=(string)data["folder"];
                state("已升级至 v"+data["installed"],"安装文件已通过校验。打开新对话即可使用新版本工具。","保留原授权和整理记录。","打开会话地图","open");
                return;
            }
            if(op=="confirm"){
                string[] keys={"操作范围","插件","本地市场","授权","保留内容"};
                string[] status={"当前 Windows 用户","Codex Map Lite","codex-map-lab","撤销本机 Lite 的全部项目授权","对话、收藏、备注、布局及缓存"};
                for(int i=0;i<5;i++){
                    Controls.OfType<Label>().First(l=>l.Top==rows[i].Top&&l.Left<rows[i].Left).Text="    "+keys[i];
                    row(i,status[i],ink);
                }
                state("卸载 Codex Map Lite？","移除插件并保留收藏、备注。要删除请先在地图中清除本地数据。","不删除 Codex 历史、项目文件或其他插件。","确认卸载","remove");
                close.Text="取消";return;
            }
            if(op=="open"){
                Process.Start(new ProcessStartInfo(node,"switch.cjs --show"){WorkingDirectory=app,UseShellExecute=false,CreateNoWindow=true});
                busy=false;Close();return;
            }
            if(op=="remove"){
                heading.Text="正在卸载插件…";
                await Task.Run(()=>{CloseSwitch();Call("uninstall --yes");});
                state("已卸载 Codex Map Lite","插件、本地市场和 Lite 授权已移除。","如原对话中仍有旧工具，请重新打开 Codex。","完成","close");
                close.Visible=false;return;
            }
            heading.Text="正在检测环境…";summary.Text="核对插件文件、运行环境和 Codex 登录状态。";
            var info=await Task.Run(()=>Call("doctor"));
            display(info);
            bool installed=(bool)info["intact"];
            if(op=="install"){
                if(!installed){
                    heading.Text="正在安装插件…";summary.Text="安装到当前用户的 Codex，保留原有项目授权。";
                    await Task.Run(()=>{CloseSwitch();Call("install");});
                    info=await Task.Run(()=>Call("doctor"));
                    if(!(bool)info["intact"])throw new InvalidOperationException("安装后的文件校验未通过。请重新安装。");
                    display(info);
                }
                installed=true;
            }
            string version=(string)info["installed"];
            string summaryText=installed?"Codex 已启用 v"+version+"，插件文件校验通过。":
                (string)info["issue"]=="runtime"?"Node.js 启动路径已变更。重新安装可更新路径并保留授权与备注。":
                (version.Length==0?"本机尚未安装 Lite。":"本机版本为 v"+version+"，可安装此版本进行更新或修复。");
            string login=(string)info["account"];
            string title=op=="install"?"插件已就绪":"运行环境正常";
            if(!installed)state(title,summaryText,"安装仅对当前 Windows 用户生效。","安装插件","install");
            else if(login=="ready")state(title,summaryText,"打开后切回 Codex 即可查看地图。右上角可切回对话。","打开会话地图","open");
            else if(login=="select")state(title,summaryText,"在地图里勾选一个或多个项目，确认后才会读取问答。","选择项目并授权","open");
            else state("请先登录 Codex",summaryText,"登录 ChatGPT 后，返回此处重新检测。","重新检测","doctor");
        }catch(Exception e){
            result=1;
            state("操作未完成",e is InvalidOperationException?e.Message:"请检查安装包是否完整、程序是否被系统拦截。","请按提示处理后重试。", "重试",op);
        }finally{
            busy=false;
            if(!IsDisposed){
                primary.Enabled=close.Enabled=report.Enabled=updates.Enabled=true;
                if(snapshot!=null){
                    Refresh();
                    using(var bitmap=new Bitmap(ClientSize.Width,ClientSize.Height)){
                        using(var g=Graphics.FromImage(bitmap)){
                            g.Clear(BackColor);
                            foreach(Control c in Controls){
                                if(!c.Visible)continue;
                                using(var b=new Bitmap(c.Width,c.Height)){
                                    c.DrawToBitmap(b,c.ClientRectangle);g.DrawImageUnscaled(b,c.Location);
                                }
                            }
                        }
                        using(var output=File.Open(snapshot,FileMode.CreateNew))bitmap.Save(output,System.Drawing.Imaging.ImageFormat.Png);
                    }
                    Close();
                }
            }
        }
    }
    [STAThread]
    static int Main(string[] args){
        SetProcessDPIAware();Application.EnableVisualStyles();
        if(args.Length==2&&args[0]=="--snapshot")snapshot=args[1];
        bool first;
        using(var mutex=new System.Threading.Mutex(true,@"Local\CodexMapLiteSetup",out first)){
            if(!first){MessageBox.Show("已有插件管理窗口，请先完成当前操作。","Codex Map Lite");return 2;}
            Application.Run(new Setup());
        }
        return result;
    }
}
