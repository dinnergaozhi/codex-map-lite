using System;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.IO;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

// Test only. Foreground transitions are deterministic, both HWNDs, UI Automation
// trees, DPI and client geometry are real. No installed window is manipulated.
public sealed partial class MapSwitch {
    static IntPtr simulatedFocus;
    static IntPtr GetForegroundWindow(){return simulatedFocus;}
    static async Task<Form> fixture(CoreWebView2Environment env,string title,int left,bool valid){
        var f=new Form{Text=title,StartPosition=FormStartPosition.Manual,Bounds=new Rectangle(left,95,650,410),ShowInTaskbar=false};
        var web=new WebView2{Dock=DockStyle.Fill};
        f.Controls.Add(web);
        f.Show();
        await web.EnsureCoreWebView2Async(env);
        var done=new TaskCompletionSource<bool>();
        web.NavigationCompleted+=(s,e)=>done.TrySetResult(e.IsSuccess);
        web.NavigateToString("<html><head><title>"+title+"</title></head><body><div role='group' aria-label='heading' class='"+
          (valid?"shell-header-controls":"companion")+"' style='width:85%;height:45px'>Workspace</div></body></html>");
        if(!await done.Task)throw new Exception("fixture failed");
        return f;
    }
    static async Task probe(MapSwitch bar,IntPtr focus,IntPtr expected){
        simulatedFocus=focus;
        bar.followWindow();
        for(int i=0;i<120&&bar.probing;i++)await Task.Delay(40);
        if(bar.probing||bar.target!=expected||bar.panel.Bounds!=coverage(bar.window(),bar.header)||bar.panel.Bounds.IsEmpty)
            throw new Exception("unexpected binding "+bar.target+" expected "+expected+" panel="+bar.panel.Bounds+" header="+bar.header+" client="+bar.window());
    }
    public static void MonitorDpi(){SetThreadDpiAwarenessContext(new IntPtr(-4));}
    public static async Task CheckWindows(){
        var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"runtime"),null);
        using(var a=await fixture(env,"Workspace A",20,true))
        using(var b=await fixture(env,"Workspace B",700,true))
        using(var c=await fixture(env,"Companion",180,false)){
            var ha=a.Handle;var hb=b.Handle;
            await Task.Delay(400);
            firstBar=await Task.Run(()=>workspaceHeader(ha,out firstTitle));
            if(firstBar.IsEmpty)throw new Exception("UIA workspace A header not found");
            using(var bar=new MapSwitch(ha,"unused",false)){
                var handle=bar.Handle;
                await probe(bar,hb,hb);
                await probe(bar,c.Handle,hb);
                b.Close();
                await probe(bar,ha,ha);
                Console.WriteLine("PASS two WebView2 windows A to B, reject companion, B closed to A");
            }
        }
    }
}
class WindowProbe {
    [STAThread] public static void Main(){
        MapSwitch.MonitorDpi();Application.EnableVisualStyles();
        var f=new Form{ShowInTaskbar=false,Opacity=0};
        f.Shown+=async(s,e)=>{
            try{await MapSwitch.CheckWindows();}
            catch(Exception ex){Console.WriteLine(ex.GetType().Name+" "+ex.Message);Environment.ExitCode=1;}
            finally{f.Close();}
        };
        Application.Run(f);
    }
}
