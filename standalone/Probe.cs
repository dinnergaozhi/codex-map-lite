using System;
using System.Diagnostics;
using System.Text;
using System.Web.Script.Serialization;
using System.Linq;
using System.Windows.Automation;
public sealed partial class MapSwitch {
    public static int Probe(string source){
        SetThreadDpiAwarenessContext(new IntPtr(-4));
        var d=new JavaScriptSerializer().Deserialize<Destination>(source);
        Guid id=Guid.ParseExact(d.session,"D");
        if(!d.unique)return 3;
        Process.Start(new ProcessStartInfo("codex://threads/"+id.ToString("D")){UseShellExecute=true});
        if(locateQuestion(d).GetAwaiter().GetResult())return 0;
        var h=GetForegroundWindow();
        if(!codexWindow(h)){
            var ids=new[]{"ChatGPT","Codex"}.SelectMany(n=>Process.GetProcessesByName(n)).Select(p=>p.Id).ToArray();
            h=findWorkspace(ids);
            if(h==IntPtr.Zero)return 4;
            Console.WriteLine("background title matches="+(compact(firstTitle)==compact(d.title))+", activated="+SetForegroundWindow(h));
            if(locateQuestion(d).GetAwaiter().GetResult())return 0;
        }
        string title;
        if(workspaceHeader(h,out title).IsEmpty)return 5;
        if(compact(title)!=compact(d.title))return 6;
        var doc=AutomationElement.FromHandle(h).FindFirst(TreeScope.Descendants,new PropertyCondition(AutomationElement.AutomationIdProperty,"RootWebArea"));
        Console.WriteLine("transcript="+(transcript(doc,10)!=null));
        var cache=new CacheRequest();
        cache.Add(AutomationElement.NameProperty);
        cache.Add(AutomationElement.ClassNameProperty);
        int matches=0,bubbles=0,areas=0,buttons=0;
        using(cache.Activate())foreach(AutomationElement node in doc.FindAll(TreeScope.Descendants,Condition.TrueCondition)){
           string name=compact(node.Cached.Name);
           if(node.Cached.ClassName.Contains("thread-scroll-container"))areas++;
           if(node.Cached.ClassName.Contains("bg-user-message"))bubbles++;
           if(name.StartsWith("跳转到用户消息")||name.StartsWith("Jump to user message")){
              buttons++;
              var num=System.Text.RegularExpressions.Regex.Match(name,@"\d+");
              Console.WriteLine("marker="+num.Value+" length="+name.Length+" has prefix="+name.Contains(compact(d.prefix).Substring(0,Math.Min(8,compact(d.prefix).Length)))+" native="+node.Cached.ClassName.Contains("w-9"));
           }
           if(name.Length>4&&(name.StartsWith(compact(d.prefix))||compact(d.prefix).StartsWith(name))){
               matches++;Console.WriteLine("matched text in user bubble="+userBubble(node)+" offscreen="+node.Current.IsOffscreen);
           }
        }
        Console.WriteLine("areas="+areas+" bubbles="+bubbles+" buttons="+buttons+" matches="+matches);
        return 7;
    }
}
class MapSwitchProbe {
    public static int Main(){try{return MapSwitch.Probe(Encoding.UTF8.GetString(Convert.FromBase64String(Console.ReadLine())));}catch(Exception e){Console.WriteLine(e.GetType().Name+" "+e.HResult+" "+e.StackTrace);return 9;}}
}
