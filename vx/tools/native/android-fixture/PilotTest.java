package app.vezham.lab;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import java.nio.file.Path;

// Only bundled in the disposable instrumentation APK. Never link this code into either app.
public final class PilotTest extends Instrumentation {
    @Override public void onCreate(Bundle arguments) {
        super.onCreate(arguments);
        Bundle result = new Bundle();
        try {
            Context target = getTargetContext();
            String id = target.getPackageName();
            if (!getContext().getPackageName().equals(id + ".fixture")
                    || !("ranchu".equals(Build.HARDWARE) || "goldfish".equals(Build.HARDWARE))) {
                throw new IllegalStateException("Requires the matching virtual device");
            }
            String store;
            if (id.equals("app.vezham.todos.exact3.connected")) store = "todos.sqlite";
            else if (id.equals("app.vezham.notes.exact3")) store = "notes.sqlite";
            else throw new IllegalArgumentException("Unknown pilot");
            Path dir = target.getNoBackupFilesDir().toPath();
            String response = FixtureFiles.exchange(dir.resolve(store), arguments.getString("run"),
                    arguments.getString("seed"), arguments.getString("previous"));
            result.putString("fixture", response);
            finish(Activity.RESULT_OK, result);
        } catch (Exception failure) {
            result.putString("refused", failure.getClass().getSimpleName());
            finish(Activity.RESULT_CANCELED, result);
        }
    }
}
