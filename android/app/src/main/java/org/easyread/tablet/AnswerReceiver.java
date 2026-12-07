package org.easyread.tablet;
import android.content.*;
import android.os.Bundle;
import org.json.*;

public class AnswerReceiver extends BroadcastReceiver {
    static final String UPDATED="org.easyread.tablet.ANSWER";
    public void onReceive(Context context,Intent in){
        String job=in.getData()==null?null:in.getData().getLastPathSegment();
        if(job==null)return;
        SharedPreferences prefs=context.getSharedPreferences("shelf",0);
        String pending=prefs.getString("ai."+job,null);if(pending==null)return;
        try{
            JSONObject ticket=new JSONObject(pending);Bundle result=in.getBundleExtra("result");
            String answer=result==null?"Termux 没有返回结果，请重新提问。":answer(ticket,result);
            ticket.put("answer",answer).put("done",true);
            String key="chat."+ticket.getString("book");
            SharedPreferences.Editor edit=prefs.edit().remove("ai."+job);
            if(job.equals(new JSONObject(prefs.getString(key,"{}")).optString("job")))edit.putString(key,ticket.toString());
            edit.commit();
            context.sendBroadcast(new Intent(UPDATED).setPackage(context.getPackageName()));
        }catch(JSONException ignored){}
    }
    private static String answer(JSONObject ticket,Bundle result){
        int exit=result.getInt("exitCode",-1);
        if(exit==124||exit==137)return "提问等待超过五分钟，任务已结束。请检查平板网络后重试。";
        String output=result.getString("stdout","");
        String text=output,detail=result.getString("errmsg","");
        if("jsonl".equals(ticket.optString("format"))){
            text="";
            // 只显示最终的助手文本；命令输出、推理和文章原文不作为答案。
            for(String line:output.split("\n")){
                try{
                    JSONObject event=new JSONObject(line);
                    JSONObject item=event.optJSONObject("item"),error=event.optJSONObject("error");
                    if("item.completed".equals(event.optString("type")) && item!=null && "agent_message".equals(item.optString("type")))
                        text=item.optString("text","");
                    if("turn.failed".equals(event.optString("type"))&&error!=null)detail=error.optString("message",detail);
                }catch(JSONException ignored){}
            }
        }
        // Termux 的调用状态遵循 Android Activity.RESULT_OK（-1）；进程退出码成功时才是 0。
        boolean delivered=result.getInt("err",android.app.Activity.RESULT_OK)==android.app.Activity.RESULT_OK;
        if(exit==0 && delivered && !text.trim().isEmpty())return text.trim();
        if(detail.isEmpty()){
            for(String line:result.getString("stderr","").split("\n")){
                if(line.startsWith("Error:")||line.startsWith("error:")||line.startsWith("ERROR:"))detail=line;
            }
        }
        return "提问未完成，请在 Termux 中检查 Codex 登录与网络。"+(detail.isEmpty()?"":"\n"+detail.substring(0,Math.min(400,detail.length())));
    }
}
