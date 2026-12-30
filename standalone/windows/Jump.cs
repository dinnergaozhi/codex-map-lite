using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Automation;
using System.Web.Script.Serialization;

public sealed partial class MapSwitch {
    public sealed class Destination {
        public string session {get;set;}
        public string title {get;set;}
        public string prefix {get;set;}
        public int number {get;set;}
        public int count {get;set;}
        public bool repeated {get;set;}
        public bool unique {get;set;}
    }
    bool jumping;
    static string compact(string value){return Regex.Replace(value??"",@"\s+"," ").Trim();}
    static bool userBubble(AutomationElement node){
        for(int i=0;node!=null&&i<9;i++){
            if(node.Current.ClassName.Contains("bg-user-message"))return true;
            node=TreeWalker.RawViewWalker.GetParent(node);
        }
        return false;
    }
    static AutomationElement transcript(AutomationElement doc,int depth){
        if(depth<=0)return null;
        foreach(AutomationElement el in doc.FindAll(TreeScope.Children,Condition.TrueCondition)){
            var cls=el.Current.ClassName;
            if(cls.Contains("thread-scroll-container"))return el;
            if(cls.Contains("app-shell-left-panel")||cls.Contains("shell-header-controls"))continue;
            if(el.Current.ControlType!=ControlType.Group&&el.Current.ControlType!=ControlType.Pane)continue;
            var area=transcript(el,depth-1);
            if(area!=null)return area;
        }
        return null;
    }
    static AutomationElementCollection controls(AutomationElement area,ControlType type){
        var cache=new CacheRequest();
        cache.Add(AutomationElement.NameProperty);
        using(cache.Activate())return area.FindAll(TreeScope.Descendants,new PropertyCondition(AutomationElement.ControlTypeProperty,type));
    }
    static bool rail(AutomationElement doc,Destination d,IntPtr h){
        var markers=new Dictionary<int,AutomationElement>();
        foreach(AutomationElement button in controls(doc,ControlType.Button)){
            var match=Regex.Match(button.Cached.Name,@"^(?:跳转到用户消息|Jump to user message)\s*(\d+)(?!\d)");
            int n;
            if(!match.Success||!Int32.TryParse(match.Groups[1].Value,out n))continue;
            if(n<1||n>d.count||markers.ContainsKey(n))return false;
            markers.Add(n,button);
        }
        if(markers.Count!=d.count||GetForegroundWindow()!=h||compact(doc.Current.Name)!=compact(d.title))return false;
        ((InvokePattern)markers[d.number].GetCurrentPattern(InvokePattern.Pattern)).Invoke();
        return true;
    }
    static bool reveal(AutomationElement area,Destination d,IntPtr h,bool invoked){
        var text=compact(d.prefix);
        var bounds=area.Current.BoundingRectangle;
        foreach(AutomationElement el in controls(area,ControlType.Text)){
            var candidate=compact(el.Cached.Name);
            if(candidate.Length==0||!(candidate.StartsWith(text,StringComparison.Ordinal)||
                (candidate.Length>=8&&text.StartsWith(candidate,StringComparison.Ordinal))))continue;
            if(!userBubble(el)||GetForegroundWindow()!=h)continue;
            var box=el.Current.BoundingRectangle;
            if(!box.IsEmpty&&!el.Current.IsOffscreen&&box.Top>=bounds.Top-2&&box.Top<bounds.Bottom-8)
                return !d.repeated||invoked;
            if(!invoked&&!d.repeated){
                object pattern;
                if(el.TryGetCurrentPattern(TextPattern.Pattern,out pattern))
                    ((TextPattern)pattern).DocumentRange.ScrollIntoView(true);
            }
        }
        return false;
    }
    static async Task<bool> locateQuestion(Destination d){
        var timer=Stopwatch.StartNew();
        bool invoked=false,atStart=false;
        IntPtr selected=IntPtr.Zero;
        while(timer.ElapsedMilliseconds<7000){
            await Task.Delay(invoked?220:140);
            var h=GetForegroundWindow();
            if(!codexWindow(h)){if(selected!=IntPtr.Zero)return false;continue;}
            if(selected!=IntPtr.Zero&&selected!=h)return false;
            try{
                var win=AutomationElement.FromHandle(h);
                var doc=win.FindFirst(TreeScope.Descendants,new PropertyCondition(AutomationElement.AutomationIdProperty,"RootWebArea"));
                if(doc==null||compact(doc.Current.Name)!=compact(d.title)){
                    if(selected!=IntPtr.Zero)return false;
                    continue;
                }
                if(!d.unique)return false;
                selected=h;
                var area=transcript(doc,10);
                if(area==null)continue;
                if(!invoked&&d.count>=4&&rail(doc,d,h)){
                    invoked=true;
                    try{area.SetFocus();}catch(InvalidOperationException){}
                    continue;
                }
                if(!invoked&&!atStart&&d.number==1&&GetForegroundWindow()==h){
                    object pattern;
                    if(area.TryGetCurrentPattern(ScrollPattern.Pattern,out pattern)&&((ScrollPattern)pattern).Current.VerticallyScrollable){
                        ((ScrollPattern)pattern).SetScrollPercent(-1,0);
                        atStart=true;
                        continue;
                    }
                }
                if(reveal(area,d,h,invoked))return true;
                if(d.repeated&&invoked)return false;
            }catch(ElementNotAvailableException){}catch(InvalidOperationException){}
        }
        return false;
    }
    async void jump(string message){
        if(jumping||locked||denied||!canShow())return;
        jumping=true;
        try{
            var d=new JavaScriptSerializer().Deserialize<Destination>(message);
            Guid id;
            if(d==null||!Guid.TryParseExact(d.session,"D",out id)||String.IsNullOrWhiteSpace(d.title)||
                String.IsNullOrWhiteSpace(d.prefix)||d.number<1||d.number>d.count)return;
            choose(false);
            // Only the canonical UUID goes to the registered Codex protocol.
            Process.Start(new ProcessStartInfo("codex://threads/"+id.ToString("D")){UseShellExecute=true});
            var ok=await Task.Run(()=>locateQuestion(d));
            log(ok?"question visible":"question unconfirmed");
            if(!ok&&!finished&&Visible)hint.Show("已请求打开原对话，未能核实提问位置。",this,0,Height+2,3500);
        }catch{
            log("jump unavailable");
            if(!finished&&Visible)hint.Show("无法打开原对话，请检查 Codex 链接设置。",this,0,Height+2,3500);
        }finally{jumping=false;}
    }
}
