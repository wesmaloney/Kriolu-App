package app.kriolu.learn;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.view.View;
import android.view.Window;
import androidx.core.graphics.ColorUtils;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Colours the strips behind the phone's status bar (top) and navigation buttons (bottom) to match the page, which sends its
 * colours whenever the screen or theme changes (syncSystemBars in index.html). The clock and icons are then drawn dark or
 * white, whichever stands out more on that colour. Without this, Android 15 and newer leave the strips near-white with
 * white icons. Copied into the Android project by scripts/patch-android.js.
 */
@CapacitorPlugin(name = "KrioluBars")
public class KrioluBarsPlugin extends Plugin {

    // The splash screen's colour, until the page sends its own
    private static final int SPLASH = Color.parseColor("#0A4D68");
    private int top = SPLASH;
    private int bottom = SPLASH;

    /** Android 15 and newer: the page sits between the bars, and what shows behind them is its parent's background. */
    private final class Strips extends Drawable {
        private final Paint paint = new Paint();

        @Override
        public void draw(Canvas canvas) {
            canvas.drawColor(bottom);
            paint.setColor(top);
            canvas.drawRect(0, 0, getBounds().right, getBridge().getWebView().getTop(), paint);
        }

        @Override
        public void setAlpha(int alpha) {}

        @Override
        public void setColorFilter(ColorFilter filter) {}

        @Override
        public int getOpacity() {
            return PixelFormat.OPAQUE;
        }
    }

    @Override
    public void load() {
        getActivity().runOnUiThread(() -> {
            View web = getBridge().getWebView();
            if (web.getParent() instanceof View) {
                View parent = (View) web.getParent();
                parent.setBackground(new Strips());
                // The page moves when the bars are first measured, the phone turns or the keyboard opens
                web.addOnLayoutChangeListener((v, l, t, r, b, ol, ot, or, ob) -> parent.invalidate());
            }
            apply();
        });
    }

    @PluginMethod
    public void set(PluginCall call) {
        final int newTop;
        final int newBottom;
        try {
            newTop = opaque(call.getString("top", ""));
            newBottom = opaque(call.getString("bottom", ""));
        } catch (RuntimeException e) {   // not a colour
            call.reject("top and bottom must be colours such as #0A4D68", "BAD_COLOR");
            return;
        }
        getActivity().runOnUiThread(() -> {
            top = newTop;
            bottom = newBottom;
            apply();
            call.resolve();
        });
    }

    private static int opaque(String color) {
        return Color.parseColor(color) | 0xFF000000;
    }

    /** True when dark icons stand out more than white ones on this colour. */
    private static boolean wantsDarkIcons(int color) {
        return ColorUtils.calculateContrast(Color.BLACK, color) > ColorUtils.calculateContrast(Color.WHITE, color);
    }

    @SuppressWarnings("deprecation")   // the two set...BarColor calls are for Android 14 and older; newer ones ignore them
    private void apply() {
        Window window = getActivity().getWindow();
        WindowInsetsControllerCompat icons = WindowCompat.getInsetsController(window, window.getDecorView());
        window.setStatusBarColor(top);
        icons.setAppearanceLightStatusBars(wantsDarkIcons(top));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {   // older phones can't draw dark navigation buttons
            window.setNavigationBarColor(bottom);
            icons.setAppearanceLightNavigationBars(wantsDarkIcons(bottom));
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) window.setNavigationBarContrastEnforced(false);
        View web = getBridge().getWebView();
        if (web.getParent() instanceof View) ((View) web.getParent()).invalidate();
    }
}
