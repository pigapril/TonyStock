import { useContext, useMemo } from 'react';
import { AuthContext } from './AuthContext';
import { subscriptionService } from '../../api/subscriptionService';

export function useAuth() {
    const context = useContext(AuthContext);
    
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }

    const { 
        user, 
        loading, 
        error, 
        logout, 
        clearAuthState,
        checkAuthStatus,
        renderGoogleButton,
        googleScriptStatus,
        ensureGoogleIdentityLoaded,
        requestEmailOtp,
        verifyEmailOtp,
        isAdmin,
        adminLoading,
        checkAdminStatus
    } = context;

    // 計算 watchlist 存取權限
    const watchlistAccess = useMemo(() => {
        if (!user) return false;
        
        // 檢查臨時免費模式
        const isTemporaryFreeMode = process.env.REACT_APP_TEMPORARY_FREE_MODE === 'true';
        if (isTemporaryFreeMode) return true;
        
        // 獲取用戶計劃，預設為 'free'
        const userPlan = user.plan || 'free';
        
        // 檢查 watchlist 功能是否對該計劃啟用
        return subscriptionService.isFeatureEnabled(userPlan, 'watchlist');
    }, [user]);

    return {
        user,
        loading,
        error,
        isAuthenticated: Boolean(user),
        watchlistAccess,
        logout,
        clearAuthState,
        checkAuthStatus,
        renderGoogleButton,
        googleScriptStatus,
        ensureGoogleIdentityLoaded,
        requestEmailOtp,
        verifyEmailOtp,
        isAdmin,
        adminLoading,
        checkAdminStatus
    };
} 
